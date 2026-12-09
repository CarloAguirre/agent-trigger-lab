import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {multiUuid,multiSecret,validMultiAuthorizedActivity,type MultiAuthorizedActivity,type ScopedPlannedActivity,type AgentCapabilities} from '@agent/contracts';
import type {CurrentProjectState} from '../../projects/repositories/current-project-state.repository.js';
import type {PostgresMultiExecutionStore} from '../repositories/postgres-multi-execution.store.js';
import {initialMultiExecution,fenceExecution,activityBranch} from '../domain/execution-state.js';
import {scheduleMultiAgent} from '../domain/scheduler.js';
import {createMultiCoordinator,safeMultiFailure,type CoordinatorOptions} from './coordinator.js';
import {createCoordinatorSessionPort} from './coordinator-sessions.js';
import {createCandidateCdQueue} from './candidate-cd-queue.js';
import {createGithubActivityAdapter,type GithubActivityConfig} from '../infrastructure/github-activity.js';
import {createGithubNativeMergeAdapter} from '../infrastructure/github-native-merge.js';
import {createGithubPrPolicyReader} from '../infrastructure/github-pr-policy.js';
import type {createMultiMcpClient} from '../infrastructure/multi-mcp-client.js';
import type {createLocalCd} from '../../local-cd/local-cd.service.js';
type SessionPort=ReturnType<typeof createCoordinatorSessionPort>;
type Coordinator=ReturnType<typeof createMultiCoordinator>;
export interface MultiPlayRequest {proposalHash:string;agentCount:1|2;experimentalHostConfirmed:true}
interface Options {
 store:Pick<PostgresMultiExecutionStore,'initialize'|'read'|'compareAndSwap'>;
 current:(id:string)=>Promise<CurrentProjectState>;
 client:ReturnType<typeof createMultiMcpClient>;
 localCd:ReturnType<typeof createLocalCd>;
 assertOwned:()=>void;
 now?:()=>number;
 interval?:number;
 /** Trusted test/composition ports; not user-controlled. */
 makeCoordinator?:(options:CoordinatorOptions)=>Coordinator;
 github?:(config:GithubActivityConfig)=>CoordinatorOptions['github'];
 native?:(config:GithubActivityConfig,reader:CoordinatorOptions['readPolicy'])=>CoordinatorOptions['native'];
 readPolicy?:(repository:string)=>CoordinatorOptions['readPolicy'];
}
const capabilities:AgentCapabilities={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
function check(v:unknown,m:string):asserts v{if(!v)throw Error(m)}
/** One active run at a time. Only clean, verified completion permits a new
 * project in the same process. Interrupted runs retain the dispatch fence. */
export function createMultiRuntime(o:Options){
 const now=o.now??Date.now,interval=o.interval??5000;
 check(Number.isSafeInteger(interval)&&interval>=0,'Invalid polling interval');
 type Run={id:string;deadline:number;preflightDeadline:number;diagnostic?:ReturnType<typeof safeMultiFailure>;sessions:SessionPort;coordinator:Coordinator;started:boolean;halted:boolean;failure:boolean};
 let run:Run|undefined,used=false,resetFailed=false,closed=false,timer:ReturnType<typeof setTimeout>|undefined,pumping:Promise<void>|undefined,issuing:Promise<unknown>|undefined,shutdown:Promise<void>|undefined;
 function reusable(){
  if(resetFailed||!run||run.failure||pumping||issuing)return false;
  const status=run.coordinator.status();return status.snapshot.phase==='COMPLETED'&&status.snapshot.leases.length===0&&status.sessionRevocationConfirmed===true;
 }
 function clear(){if(timer)clearTimeout(timer);timer=undefined}
 function active(r:Run){o.assertOwned();check(!closed&&!r.halted&&run===r&&now()<r.deadline,'Run stopped or expired')}
 function schedule(r:Run){
  clear();
  if(interval>0&&!closed&&!r.halted&&run===r&&r.coordinator.status().snapshot.phase==='RUNNING')timer=setTimeout(()=>{timer=undefined;void step().catch(()=>{})},interval);
 }
 function step(){
  if(pumping)return pumping;
  const r=run;if(!r||closed||r.halted)return Promise.resolve();
  pumping=(async()=>{
   let stage='RUNTIME_STEP';
   try{
    active(r);
    if(!r.started){
     stage='PANEL_PREFLIGHT';check(now()<r.preflightDeadline,'Panel preflight deadline expired');
     const ready=await r.sessions.refresh();active(r);
     if(!ready.allBound)return;
     stage='START';await r.coordinator.start();active(r);r.started=true;
    }
    stage='TICK';await r.coordinator.tick();
    if(r.coordinator.status().snapshot.phase==='RUNNING'){stage='DISPATCH';active(r);await r.coordinator.dispatchReady()}
   }catch(e){
    if(!r.halted){r.diagnostic=r.coordinator.status().failure??safeMultiFailure(stage,e,now());if(!r.coordinator.status().failure)console.warn('[ACC v9] '+r.diagnostic.stage+': '+r.diagnostic.reason);r.failure=true;r.halted=true;await r.coordinator.stop().catch(()=>{})}
   }
  })().finally(()=>{pumping=undefined;schedule(r)});
  return pumping;
 }
 async function play(id:string,data:MultiPlayRequest){
  check(!closed&&(!used||reusable())&&!issuing&&multiUuid(id)&&multiSecret(data.proposalHash)&&[1,2].includes(data.agentCount)&&data.experimentalHostConfirmed===true,'Experimental Play unavailable');
  // Capture the completed run before the issuing lock is set.
  const previous=used?run:undefined;
  // The issuing lock protects preflight; consume the run only before the first durable write.
  const work=(async()=>{
   o.assertOwned();
   const current=await o.current(id),p=current.planner,g=current.integrations.github;
   check(current.planRevisionHash&&p?.phase==='PLAN_REVIEWED'&&p.context.schema===2&&p.plan?.proposalHash===data.proposalHash&&p.context.projectId===id,'Reviewed scoped plan required');
   const repo=p.context.repository;
   check(g&&g.repository===repo.name&&g.branch===repo.branch&&g.baseSha===repo.sha&&isDeepStrictEqual(g.workflow,repo.workflow)&&g.permissions.push===true&&p.pstackRef===current.integrations.pstack?.ref&&p.context.methodology.repository===current.integrations.pstack?.repository,'GitHub or Pstack configuration differs from reviewed plan');
   const activities=p.plan.activities.map(a=>{check('paths' in a,'Exact activity scope required');return a as ScopedPlannedActivity});
   check(activities.some(a=>a.mode==='AGENT'),'No agent work');
   scheduleMultiAgent({activities,order:p.plan.order,records:[],agents:[],maxConcurrent:data.agentCount});
   o.localCd.assertReady(repo.name);
   check(!closed&&!await o.store.read(id),'Project already has multi-agent history');
   const initial=initialMultiExecution(id,randomUUID(),p.plan.proposalHash,repo.sha,data.agentCount),deadline=now()+3600000;
   const defs=Array.from({length:data.agentCount},(_,i)=>({binding:{projectId:id,executionId:initial.executionId,proposalHash:initial.proposalHash,repository:repo.name,agentId:'agent-'+(i+1),provider:'chatgpt' as const},capabilities}));
   // Reject a reviewed task that cannot cross the exact dispatch contract
   // before initializing the execution or creating any GitHub ref.
   for(const a of activities.filter(a=>a.mode==='AGENT'&&!a.blockers.length)){
    const sample={...defs[0].binding,activity:a,lease:{leaseId:randomUUID(),activityId:a.id,agentId:defs[0].binding.agentId,attempt:1,baseSha:repo.sha,branch:activityBranch(id,a.id,1),expiresAt:deadline}};
    check(validMultiAuthorizedActivity(sample)&&a.acceptance.length>0&&a.principles.length>0&&Buffer.byteLength(JSON.stringify(sample))<=24000,'Reviewed activity cannot be delivered by the panel');
   }
   const sessions=createCoordinatorSessionPort(o.client,defs,data.agentCount);
   const config:GithubActivityConfig={repository:repo.name,baseBranch:repo.branch,baseSha:repo.sha,workflowId:repo.workflow.id,workflowPath:repo.workflow.path};
   const readPolicy=(o.readPolicy??createGithubPrPolicyReader)(repo.name);
   const coordinator=(o.makeCoordinator??createMultiCoordinator)({initial,activities,order:p.plan.order,policy:{repository:repo.name,workflowId:repo.workflow.id},store:{read:async id=>{o.assertOwned();return o.store.read(id)},compareAndSwap:async(before,after)=>{o.assertOwned();return o.store.compareAndSwap(before,after)}},sessions,github:(o.github??createGithubActivityAdapter)(config),native:(o.native??createGithubNativeMergeAdapter)(config,readPolicy),readPolicy,cd:createCandidateCdQueue(o.localCd,now),now,deadline,verificationTtl:45*60000,ciTtl:10*60000,cdTtl:10*60000,assertOwned:o.assertOwned});
   o.assertOwned();check(!closed,'Runtime closed');
   if(previous){
    const prior=previous.coordinator.status().snapshot;
    resetFailed=true;await o.client.reset(prior.executionId);o.assertOwned();check(!closed,'Runtime closed');
    run=undefined; // Old coordinator has completed and its stop is settled.
   }
   used=true; // An ambiguous initialize is not retried within this runtime.
   check(await o.store.initialize(initial,current.planRevisionHash,current.version),'Execution already exists');
   const r:Run={id,deadline,preflightDeadline:deadline-3300000,sessions,coordinator,started:false,halted:false,failure:false};run=r;resetFailed=false;
   try{
    active(r);const launches=await sessions.issue(deadline);active(r);schedule(r);
    return {projectId:id,executionId:initial.executionId,expiresAt:deadline,launches:launches.map(l=>({agentId:l.agentId,provider:l.provider,sessionId:l.sessionId,prompt:'Vincula únicamente este agente ACC v9 con bind_multi_agent_v90 usando sessionId '+l.sessionId+' y bootstrap '+l.bootstrap+'. No ejecutes actividades hasta recibir la continuación del panel. El panel entregará el alcance exacto tras confirmación persistente de ACC, sin credenciales en el mensaje. Respeta las confirmaciones del host.'}))};
   }catch(e){r.failure=true;r.halted=true;await coordinator.stop().catch(()=>{});throw e}
  })();
  issuing=work;try{return await work}finally{issuing=undefined}
 }
 async function claim(c:MultiAuthorizedActivity){
  const r=run;if(!r||!r.started||r.halted||closed||issuing||c.projectId!==r.id)return false;
  const snapshot=r.coordinator.status().snapshot;
  if(snapshot.phase!=='RUNNING'||c.executionId!==snapshot.executionId||c.proposalHash!==snapshot.proposalHash)return false;
  try{active(r);return await r.coordinator.claim(c)}catch{return false}
 }
 async function status(id:string){
  check(multiUuid(id),'Invalid project');
  const r=run;
  if(r?.id===id){
   const state=r.coordinator.status();
   return {state:state.snapshot.phase==='COMPLETED'?'COMPLETED':r.failure||state.snapshot.phase==='RECONCILING'||state.snapshot.phase==='STOPPED'&&!r.halted?'RECONCILE_REQUIRED':r.halted?'STOPPED':r.started?'RUNNING':'WAITING_AGENTS',...state,failure:r.diagnostic??state.failure??null,agents:r.sessions.slots(),expiresAt:r.deadline};
  }
  const snapshot=await o.store.read(id);return {state:snapshot?snapshot.phase:used&&!reusable()?'RUNTIME_BUSY':'NOT_STARTED',snapshot};
 }
 async function acceptHuman(id:string,proposalHash:string,activityId:string,evidence:string){
  const r=run;check(r&&r.id===id&&r.started&&r.coordinator.status().snapshot.proposalHash===proposalHash,'Human acceptance unavailable');active(r);
  await r.coordinator.acceptHuman(activityId,evidence);return status(id);
 }
 async function stop(id:string){
  const r=run;check(r&&r.id===id&&!issuing&&r.coordinator.status().snapshot.phase!=='COMPLETED','Execution unavailable');
  r.halted=true;clear();await r.coordinator.stop();await pumping;return status(id);
 }
 function close(){
  closed=true;clear();
  if(run)run.halted=true;
  return shutdown??=(async()=>{
   // Stop in-flight dispatch immediately. If initialization was in flight,
   // wait for its own failure path to persist the fence.
   const before=run;
   const stop=before&&before.coordinator.status().snapshot.phase!=='COMPLETED'?before.coordinator.stop():undefined;
   const outcomes=await Promise.allSettled([issuing,pumping,stop]);
   if(run&&run!==before)await run.coordinator.stop();
   if(stop&&outcomes[2].status==='rejected')throw Error('Multi-agent shutdown not confirmed');
  })();
 }
 async function canPlan(id:string){
  const idle=()=>!closed&&(!used||reusable())&&!issuing;
  return multiUuid(id)&&idle()&&!await o.store.read(id)&&idle();
 }
 async function probeIssue(id:string,provider:'chatgpt'|'claude'){
  o.assertOwned();check(await canPlan(id),'Host diagnostic requires an idle runtime');
  const p=await o.client.probeIssue(provider);o.assertOwned();
  if(!await canPlan(id)){await o.client.probeCancel();throw Error('Runtime no longer idle')}
  return {probeId:p.probeId,provider:p.provider,expiresAt:p.expiresAt,prompt:'Ejecuta únicamente open_acc_host_probe_v91 con probeId '+p.probeId+' y bootstrap '+p.bootstrap+'. Espera la continuación automática del panel. No uses GitHub ni ejecutes actividades.'};
 }
 async function probeStatus(id:string){o.assertOwned();check(multiUuid(id),'Invalid project');return o.client.probeStatus()}
 async function probeCancel(id:string){o.assertOwned();check(await canPlan(id),'Host diagnostic requires an idle runtime');await o.client.probeCancel();return {cancelled:true}}
 return {play,claim,status,acceptHuman,stop,step,close,canPlan,probeIssue,probeStatus,probeCancel};
}
/** Startup fence for both runtime modes: no automatic remote retry. */
export async function fencePersistedMultiRuns(store:Options['store'],ids:readonly string[],assertOwned:()=>void,now=Date.now){
 for(const id of ids){
  assertOwned();const s=await store.read(id);
  if(s?.phase==='RUNNING'){
   assertOwned();check(await store.compareAndSwap(s,fenceExecution(s,s.version,now(),true)),'Interrupted multi-agent state changed');
  }
 }
}
