import type {ProjectDetail,Integrations,PlannerState,UnifiedLaunchStatus,UnifiedExecutionStart} from '@agent/contracts';
import {canResumeUnifiedRunner,unifiedSecret} from '@agent/contracts';
import {verifyReviewedPlan} from '../domain/general-state.js';
import type {GeneralRunnerEngine} from '../ports/runner-ports.js';
import type {UnifiedLaunchRecord,createUnifiedLaunchLifecycle} from './unified-launch-lifecycle.js';
type Lifecycle=ReturnType<typeof createUnifiedLaunchLifecycle>;
interface Dependencies{
 lifecycle:Lifecycle;
 read(id:string):Promise<UnifiedLaunchRecord|null>;
 readPlanning(id:string,revision:string):Promise<PlannerState|null>;
 promote(id:string,version:number,proposalHash:string,now:number):Promise<string>;
 project(id:string):Promise<ProjectDetail>;
 current(id:string):Promise<{version:number;integrations:Integrations;planner:PlannerState|null;planRevisionHash:string|null}>;
 runner:Pick<GeneralRunnerEngine,'start'|'resume'|'get'|'stopConfirmed'>;
 assertOwned():void;
 now?:()=>number;
}
// No caller-supplied repo, files or plan. Only a new execution-authorized
// launch can consume the staged snapshot. Ambiguous starts never replay.
export function createUnifiedExecutionService(d:Dependencies){
 const now=d.now??Date.now;
 let starting:string|null=null;
 let cancelled=false;
 const reconcilingLaunches=new Set<string>();
 const ending=new Map<string,Promise<UnifiedLaunchStatus>>();
 const unavailable=():never=>{throw Error('Ejecución unificada no disponible')};
 async function start(id:string,session:string):Promise<UnifiedExecutionStart>{
  if(starting||ending.size)return unavailable();
  starting=id;cancelled=false;
  let projectId:string|undefined,runnerInvoked=false;
  const check=()=>{d.assertOwned();if(cancelled)unavailable()};
  try{
   check();const status=await d.lifecycle.panelStatus(id,session),record=await d.read(id);
   if(!record||record.version!==status.version||record.executionAuthorized!==true||record.phase!=='PLAN_VALIDATED'||!record.decision||!record.planRevisionHash||(!record.recoveryFrom&&record.promotedRevisionHash)||now()>=record.grant.expiresAt)return unavailable();
   projectId=record.grant.projectId;
   const staged=await d.readPlanning(projectId,record.planRevisionHash),project=await d.project(projectId),before=await d.current(projectId);
   if(!staged||!staged.plan||staged.phase!=='AWAITING_REVIEW'||staged.plan.proposalHash!==record.decision.proposalHash)return unavailable();
   let revision:string,previousPhase:string|undefined;
   if(record.recoveryFrom){
    const prior=await d.runner.get(projectId);
    if(!prior||prior.schema!==2||!canResumeUnifiedRunner(prior.phase)||!record.promotedRevisionHash||before.planRevisionHash!==record.promotedRevisionHash||before.version!==record.projectVersion+1)return unavailable();
    verifyReviewedPlan(project,before.integrations,before.planner,prior);
    previousPhase=prior.phase;revision=record.promotedRevisionHash;
   }else{
    if(before.version!==record.projectVersion)return unavailable();
    verifyReviewedPlan(project,before.integrations,{...staged,phase:'PLAN_REVIEWED',reviewedAt:new Date(now()).toISOString()},null);
    check();revision=await d.promote(id,record.version,record.decision.proposalHash,now());
   }
   const after=await d.current(projectId),live=await d.lifecycle.panelStatus(id,session);
   if(after.planRevisionHash!==revision||after.version!==record.projectVersion+1||live.phase!=='PLAN_VALIDATED'||live.proposalHash!==record.decision.proposalHash)return unavailable();
   check();runnerInvoked=true;
   const started=await (record.recoveryFrom&&previousPhase!=='NEXT_READY'?d.runner.resume(project,after.integrations):d.runner.start(project,after.integrations,record.profile));
   check();const runner=started.runner;
   if(!runner||runner.schema!==2||runner.projectId!==projectId||runner.proposalHash!==record.decision.proposalHash||runner.branch!==record.grant.developmentBranch)return unavailable();
   const ticket=started.ticket??null;
   const reconciling=record.recoveryFrom&&runner.phase==='WAITING_COMMIT'&&runner.reconcileOnly===true;
   if(runner.phase==='WAITING_COMMIT'&&!reconciling?!unifiedSecret(ticket):ticket!==null)return unavailable();
   const running=await d.lifecycle.markRunning(id,record.decision.proposalHash);
   check();if(reconciling)reconcilingLaunches.add(id);
   return {status:running,ticket,runnerPhase:reconciling?'RECONCILING':runner.phase};
  }catch(e){
   if(runnerInvoked&&projectId){try{await d.runner.stopConfirmed(projectId)}catch{/* operator must reconcile ambiguous start */}}
   throw e;
  }finally{starting=null;cancelled=false}
 }
 function stop(id:string):Promise<UnifiedLaunchStatus>{
  const existing=ending.get(id);if(existing)return existing;
  const task=stopInternal(id).finally(()=>{ending.delete(id)});ending.set(id,task);return task;
 }
 async function stopInternal(id:string):Promise<UnifiedLaunchStatus>{
  if(starting===id)cancelled=true;
  const record=await d.read(id);
  reconcilingLaunches.delete(id);
  if(!record||['STOPPED','EXPIRED'].includes(record.phase))return d.lifecycle.get(id);
  // Revoke the runner even if a concurrent durable transition wins the
  // first CAS. Stop itself is idempotent and may safely reconcile once.
  try{
   try{return await d.lifecycle.stop(id)}catch(e){if(!(e instanceof Error)||e.message!=='El estado cambió; consulta antes de continuar')throw e;return await d.lifecycle.stop(id)}
  }finally{if(record?.executionAuthorized)await d.runner.stopConfirmed(record.grant.projectId)}
 }
 async function observe(id:string):Promise<UnifiedLaunchStatus>{
  const record=await d.read(id);
  if(record?.phase==='RUNNING'&&starting!==id){
   const runner=await d.runner.get(record.grant.projectId);
   // NEXT_READY is transient in a live session, but final in reconcile-only
   // mode. Do not revoke between successful ordinary activities.
   if(runner&&(['INTERRUPTED','STOPPED','EXPIRED','PROJECT_COMPLETED','HUMAN_REQUIRED','BLOCKED','CI_FAILED'].includes(runner.phase)||reconcilingLaunches.has(id)&&['NEXT_READY','BLOCKED','CI_FAILED','HUMAN_REQUIRED','PROJECT_COMPLETED'].includes(runner.phase))){
    reconcilingLaunches.delete(id);return d.lifecycle.stop(id);
   }
  }
  return expire(id);
 }
 async function expire(id:string):Promise<UnifiedLaunchStatus>{
  const before=await d.read(id),result=await d.lifecycle.expire(id);
  if(result.phase==='EXPIRED'&&before&&!['EXPIRED','STOPPED'].includes(before.phase)){
   reconcilingLaunches.delete(id);
   if(starting===id)cancelled=true;
   const record=await d.read(id);
   if(record?.executionAuthorized)await d.runner.stopConfirmed(record.grant.projectId);
  }
  return result;
 }
 return {start,stop,expire,observe};
}
