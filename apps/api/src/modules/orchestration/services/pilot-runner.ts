import {isDeepStrictEqual} from 'node:util';
import {createRunnerConcurrency} from '../infrastructure/runner-concurrency.js';
import {createDrain} from '../infrastructure/runner-drain.js';
import {runGithubCli as ghDefault,createActivityBridge} from '../infrastructure/runner-transport.js';
import {createFileRunnerStore} from '../repositories/file-runner.store.js';
import {randomUUID} from 'node:crypto';
import {PILOT_EDT,pilotBase} from '../../../../../../packages/contracts/src/pilot-targets.mjs';
import {stages,allowedChanges,nextTask,reviewableBlockers,validateDependencyReview} from '@agent/contracts';
const file='packages/contracts/src/index.ts';
import type {ProjectDetail,Integrations,RunnerState,PilotRunnerState,PilotCompletedActivity,RunnerPhase,RunnerSessionPhase,ReviewDependenciesRequest,RunnerActionResponse,PlannerState,ValidatedPlan} from '@agent/contracts';
import type {GeneralRunnerOptions,LegacyRunnerEngine,RunnerFence} from '../ports/runner-ports.js';
type ReviewedPilotPlan=PlannerState&{plan:ValidatedPlan};
type Dict=Record<string,unknown>;
function fail(message:string):never{throw Error(message)}
const active=new Set<`${RunnerPhase}`>(['PREPARING','WAITING_COMMIT','WAITING_CI']);
const sha=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
function record(v:unknown):Dict{if(!v||typeof v!=='object'||Array.isArray(v))fail('Respuesta externa inesperada');return v as Dict}
function optionalRecord(v:unknown):Dict{return v&&typeof v==='object'&&!Array.isArray(v)?v as Dict:{}}
function records(v:unknown):Dict[]{if(v==null)return [];if(!Array.isArray(v))fail('Respuesta externa inesperada');return v.map(record)}
function pilotState(s:RunnerState):PilotRunnerState{
 if(s.schema!==undefined||typeof s.activityId!=='string'||typeof s.wbs!=='string'||typeof s.title!=='string'||!Number.isSafeInteger(s.workflowId)||!Array.isArray(s.audit)||s.history!==undefined&&!Array.isArray(s.history))fail('Estado de ejecución piloto inválido');
 return s as PilotRunnerState;
}
function expiry(s:PilotRunnerState):number{if(typeof s.expiresAt!=='number'||!Number.isFinite(s.expiresAt))fail('Estado de actividad inválido');return s.expiresAt}
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
function sessionPhase(raw:unknown):`${RunnerSessionPhase}`{const phase=record(raw).phase;if(phase!=='NONE'&&phase!=='ACTIVE'&&phase!=='STOPPED'&&phase!=='EXPIRED'&&phase!=='UNAVAILABLE')fail('Estado de sesión MCP inválido');return phase}
const bridgeDefault=createActivityBridge();
import {verifyContracts,selectActivity} from '../domain/pilot-verification.js';
export function createRunner(root:string,{planner,projects,integrations,storage=createFileRunnerStore(root,1),loadContext,gh=ghDefault,bridge=bridgeDefault,now=Date.now,interval=5000,ttl=600000,sequence=false}:GeneralRunnerOptions):LegacyRunnerEngine&{stop(id:string):Promise<RunnerState|null>}{
 const timers=new Map<string,ReturnType<typeof setTimeout>>(),locks=new Set<string>(),live=new Map<string,string>(),tickets=new Map<string,string>(),ticks=new Set<string>(),stopping=new Set<string>();
 const drain=createDrain();let closed=false,closing:Promise<void>|undefined;
 const {operation,generation,invalidate,allowed,requireAllowed,serialize,queuedIds}=createRunnerConcurrency(()=>closed);
 // Historical stopped records can lack activity metadata. Keep their exact
 // persisted representation for read-only queries, but never execute them.
 const readRecord=async(id:string):Promise<RunnerState|null>=>{
  const s=await storage.read(id);
  if(s&&(s.schema!==undefined||!Array.isArray(s.audit)||s.history!==undefined&&!Array.isArray(s.history)))fail('Estado de ejecución piloto inválido');
  return s;
 };
 const read=async(id:string)=>{const s=await readRecord(id);return s?pilotState(s):null};
 const write=async(previous:PilotRunnerState|null,next:PilotRunnerState,fence?:RunnerFence)=>pilotState(await storage.write(previous,next,fence));
 function save(previous:PilotRunnerState|null,next:PilotRunnerState,{terminal=false}={}){
  const id=next.projectId,op=operation.getStore();
  return serialize(id,async()=>{requireAllowed(id);return write(previous,next,terminal?undefined:op?.fence)});
 }
 function move(s:PilotRunnerState,phase:`${RunnerPhase}`,patch:Partial<PilotRunnerState>={},options?:{terminal?:boolean}){return save(s,{...s,...patch,phase,audit:[...s.audit,{phase,at:new Date(now()).toISOString()}]},options)}
 function busy(id:string){return locks.has(id)||live.has(id)||ticks.has(id)||stopping.has(id)}
 async function runAction<T>(id:string,fn:()=>Promise<T>):Promise<T>{
  if(closed||busy(id))fail('Operación en curso');
  locks.add(id);
  try{return await drain.track(operation.run({id,generation:generation(id)},async()=>{requireAllowed(id);return fn()}))}finally{locks.delete(id)}
 }
 async function context(id:string,expected?:Integrations){
  const c:Awaited<ReturnType<NonNullable<GeneralRunnerOptions['loadContext']>>>=loadContext?await loadContext(id):{project:await projects.get(id),config:await integrations.get(id),plan:await planner.get(id)};
  if(expected&&!isDeepStrictEqual(c.config,expected))fail('Configuración o plan cambió');
  const op=operation.getStore();if(op?.id===id){requireAllowed(id);op.fence=c.fence}
  return c;
 }
 function history(s:PilotRunnerState){return s.history||[]}
 function completed(s:PilotRunnerState):PilotCompletedActivity{return {activityId:s.activityId,wbs:s.wbs,title:s.title,base:s.activityBase||s.base,commit:s.commit,runId:s.runId,conclusion:s.conclusion,contractVerified:s.contractVerified===true}}
 function dependencyReview(s:PilotRunnerState){return s.dependencyReview?.proposalHash===s.proposalHash?s.dependencyReview.selections:[]}
 async function verifyConfig(s:PilotRunnerState,expected?:Integrations){
  const c=await context(s.projectId,expected),a=selectActivity(c.project,c.config,c.plan),g=c.config.github;
  if(!g||!c.plan?.plan||s.repository!==g.repository||s.base!==g.baseSha||s.branch!=='experiment/taskflow-'+s.projectId||(!sequence&&a.id!==s.activityId)||!c.plan.plan.activities.some(x=>x.id===s.activityId)||c.plan.plan.proposalHash!==s.proposalHash||g.workflow.id!==s.workflowId)fail('Configuración o plan cambió');
  return {...c,plan:c.plan as ReviewedPilotPlan};
 }
 async function resolvedNext(s:PilotRunnerState|null){
  if(s?.phase!=='HUMAN_REQUIRED'||!s.next||!s.history?.length)return null;
  const c=await verifyConfig(s),last=s.history.at(-1);
  if(!last||last.activityId!==s.activityId||last.commit!==s.commit||last.runId!==s.runId||last.conclusion!=='success'||s.conclusion!=='success')return null;
  const n=nextTask(c.project,c.plan.plan,s.history,dependencyReview(s));
  return n.phase==='NEXT_READY'&&n.task.id===s.next.id&&n.task.resolvedBlockers?.length?n:null;
 }
 async function queue(s:PilotRunnerState){
  const c=await verifyConfig(s);
  const done=history(s).some(x=>x.activityId===s.activityId)?history(s):[...history(s),completed(s)];
  const n=nextTask(c.project,c.plan.plan,done,dependencyReview(s));
  return move(s,n.phase,{history:done,next:n.task?{id:n.task.id,wbs:n.task.wbs,title:n.task.title}:null,resolvedBlockers:n.task?.resolvedBlockers||[],message:n.message||(n.task?.resolvedBlockers?.length?'Dependencia técnica satisfecha por CI previo. Siguiente actividad preparada.':'Siguiente actividad seleccionada por dependencias. Inicia su turno explícito en ChatGPT.')});
 }
 function projection(s:PilotRunnerState):Promise<PilotRunnerState>;
 function projection(s:PilotRunnerState|null):Promise<PilotRunnerState|null>;
 async function projection(s:PilotRunnerState|null):Promise<PilotRunnerState|null>{
  if(sequence&&s?.phase==='HUMAN_REQUIRED'){
   try{const c=await verifyConfig(s),n=await resolvedNext(s),reviewed=dependencyReview(s);
    const candidates=reviewableBlockers(c.project,c.plan.plan,history(s)).filter(c=>!reviewed.some(r=>r.activityId===c.activityId&&r.index===c.index&&r.text===c.text));
    return {...s,reviewCandidates:candidates,canResumeDependency:!!n,resolvedBlockers:n?.task.resolvedBlockers||[]};
   }catch{}
  }
  return s;
 }
 async function actionState(id:string){
  let s=await read(id);requireAllowed(id);
  if(s&&active.has(s.phase)&&!live.has(id)){
   s=await move(s,'INTERRUPTED',{message:'Reinicio del backend. Seguimiento detenido; inspecciona la rama antes de otra operación.'},{terminal:true});
   if(!await endSession(id)||!await revoke(id))fail('No se pudo revocar solicitud previa');
  }
  if(sequence&&s?.phase==='COMPLETED'){try{s=await queue(s)}catch(e){s=await move(s,'BLOCKED',{message:errorText(e).slice(0,200)},{terminal:true})}}
  return s;
 }
 async function get(id:string){
  const raw=await readRecord(id);
  if(raw?.phase==='STOPPED')return raw;
  const s=raw?pilotState(raw):null;
  if(!closed&&!busy(id)&&s&&(active.has(s.phase)||sequence&&s.phase==='COMPLETED'))return runAction(id,async()=>projection(await actionState(id)));
  return projection(s);
 }
 function cancelTimer(id:string){const t=timers.get(id);if(t)clearTimeout(t);timers.delete(id)}
 function detach(id:string){cancelTimer(id);live.delete(id);tickets.delete(id)}
 async function endSession(id:string){try{await bridge({action:'session-stop',projectId:id});return true}catch{return false}}
 async function revoke(id:string){try{await bridge({action:'cancel',projectId:id});return true}catch{return false}}
 async function current(s:PilotRunnerState){
  const id=s.projectId;if(!allowed(id)||live.get(id)!==s.executionId)return false;
  const latest=await read(id);return allowed(id)&&live.get(id)===s.executionId&&latest!==null&&latest.executionId===s.executionId&&active.has(latest.phase);
 }
 async function finish(s:PilotRunnerState,phase:`${RunnerPhase}`,patch:Partial<PilotRunnerState>){
  const id=s.projectId;if(!await current(s))return read(id);
  try{return await move(s,phase,patch,{terminal:phase!=='COMPLETED'})}
  finally{detach(id);await endSession(id);await revoke(id)}
 }
 async function cleanup(id:string,error:unknown){
  try{const latest=await read(id);
   if(latest&&await current(latest))await finish(latest,'BLOCKED',{message:errorText(error).slice(0,200)});
   else if(latest&&allowed(id)&&['COMPLETED','NEXT_READY'].includes(latest.phase))await move(latest,'BLOCKED',{message:errorText(error).slice(0,200)},{terminal:true});
  }finally{detach(id);await endSession(id);await revoke(id)}
 }
 const api=async(repo:string,path:string)=>{if(!pilotBase(repo))fail('Repositorio fuera del piloto');return record(await gh(['api','repos/'+repo+'/'+path]))};
 async function tick(id:string){
 const s=await read(id);if(!s||!await current(s))return;
 try{
 if(now()>=expiry(s)){await finish(s,'EXPIRED',{message:'Tiempo límite alcanzado. No se reintentará automáticamente.'});return}
 if(sequence){const session=await bridge({action:'session-status',projectId:id});if(!await current(s))return;if(['STOPPED','EXPIRED'].includes(sessionPhase(session))){await finish(s,'STOPPED',{message:'Sesión de ChatGPT detenida o vencida.'});return}}
 await verifyConfig(s);
 const repo=s.repository,base=s.base;
 const main=await api(repo,'branches/main');if(!await current(s))return;if(optionalRecord(main.commit).sha!==base)fail('main cambió durante el piloto');
 const head=optionalRecord((await api(repo,'branches/'+encodeURIComponent(s.branch))).commit).sha;if(!await current(s))return;
 if(!sha(head))fail('SHA de rama inválido');
 if(head===(s.activityBase||base)){if(s.commit)fail('La rama retrocedió');schedule(id);return}
 if(s.commit&&head!==s.commit)fail('La rama cambió después de detectar el commit');
 const commit=await api(repo,'commits/'+head);if(!await current(s))return;
 if(commit.sha!==head||!Array.isArray(commit.parents)||commit.parents.length!==1||optionalRecord(commit.parents[0]).sha!==(s.activityBase||base)||!allowedChanges(s.wbs,commit.files)||(s.wbs==='T01.001'&&records(commit.files)[0].status!=='modified'))fail('Commit fuera del alcance autorizado o padre incorrecto');
 const content=await api(repo,'contents/'+file+'?ref='+head);if(!await current(s))return;
 if(content.encoding!=='base64'||typeof content.content!=='string'||(s.wbs==='T01.001'&&content.sha!==records(commit.files)[0].sha)||!verifyContracts(Buffer.from(content.content,'base64').toString('utf8')))fail('Contratos no cumplen la comprobación independiente de tipos y documentación');
 tickets.delete(id);const waiting=s.commit?s:await move(s,'WAITING_CI',{commit:head,contractVerified:true});
 const response=await api(repo,'actions/workflows/'+s.workflowId+'/runs?event=push&head_sha='+head+'&branch='+encodeURIComponent(s.branch)+'&per_page=10');if(!await current(s))return;
 const runs=records(response.workflow_runs).filter(r=>r.head_sha===head&&r.head_branch===s.branch&&r.workflow_id===s.workflowId&&r.event==='push');
 if(runs.length>1||runs.some(r=>r.run_attempt!==1)||waiting.runId&&runs.length&&waiting.runId!==String(runs[0].id))fail('Ejecución CI ambigua o reejecutada');
 if(!runs.length){schedule(id);return}
 const r=runs[0],runId=String(r.id);if(!/^\d+$/.test(runId))fail('Run inválido');
 const observed=waiting.runId?waiting:await move(waiting,'WAITING_CI',{runId});
 if(r.status!=='completed'){schedule(id);return}
 if(r.conclusion!=='success'){if(r.conclusion!==null&&typeof r.conclusion!=='string')fail('Conclusión CI inválida');await finish(observed,'CI_FAILED',{conclusion:r.conclusion,message:'CI no aprobado. Se requiere diagnóstico; no se publica otra corrección automáticamente.'});return}
 const jobs=await api(repo,'actions/runs/'+runId+'/jobs?filter=latest');if(!await current(s))return;
 const checks=records(jobs.jobs).filter(j=>j.head_sha===head&&j.conclusion==='success'&&j.name==='validate'&&['Install','Build workspaces','Test'].every(n=>records(j.steps).some(x=>x.name===n&&x.conclusion==='success')));
 if(checks.length!==1)fail('CI sin evidencia de compilación y pruebas esperadas');
 await verifyConfig(s);if(now()>=expiry(s))fail('Tiempo límite alcanzado antes de validar evidencia');
 const finalHead=await api(repo,'branches/'+encodeURIComponent(s.branch));if(!await current(s))return;if(optionalRecord(finalHead.commit).sha!==head)fail('La rama cambió antes de completar');
 const summary={conclusion:'success',message:'Contratos preservados, alcance y CI comprobados. Aceptación funcional final queda para QA.'};
 if(!sequence){await finish(observed,'COMPLETED',summary);return}
 const completedState=await move(observed,'COMPLETED',summary);detach(id);
 const next=await queue(completedState);
 await revoke(id);
 if(!allowed(id)||next.phase!=='NEXT_READY'||(await read(id))?.phase!=='NEXT_READY'){await endSession(id);return}
 const session=await bridge({action:'session-status',projectId:id});if(!allowed(id))return;
 if(['STOPPED','EXPIRED'].includes(sessionPhase(session))){await stopConfirmed(id);return}
 const c=await verifyConfig(next);await continueTask(c.project,c.config,next);
 }catch(e){await cleanup(id,e)}
 }
 function schedule(id:string){cancelTimer(id);if(closed||!live.has(id))return;const op=operation.getStore();if(!op)fail('Operación detenida');const t=setTimeout(()=>{timers.delete(id);ticks.add(id);void drain.track(operation.run(op,async()=>{try{await tick(id)}catch{detach(id);await endSession(id);await revoke(id)}finally{ticks.delete(id)}}))},interval);t.unref?.();timers.set(id,t)}
 async function continueTask(project:ProjectDetail,config:Integrations,previous:PilotRunnerState):Promise<RunnerActionResponse>{
 const id=project.id,c=await verifyConfig(previous,config);const repo=previous.repository,base=previous.base;
 const plan=c.plan,n=nextTask(project,plan.plan,history(previous),dependencyReview(previous));
 if(n.phase!=='NEXT_READY'||n.task.id!==previous.next?.id)fail('No hay siguiente actividad elegible');
 const a=n.task,rule=stages[a.wbs],head=previous.commit;
 if(!rule||!sha(head)||previous.conclusion!=='success')fail('Evidencia previa incompleta');
 const main=await api(repo,'branches/main'),remote=await api(repo,'branches/'+encodeURIComponent(previous.branch)),prior=await api(repo,'actions/runs/'+previous.runId);
 if(!allowed(id)||(await read(id))?.phase!=='NEXT_READY')fail('Operación detenida');
 if(optionalRecord(main.commit).sha!==base||optionalRecord(remote.commit).sha!==head||prior.head_sha!==head||prior.head_branch!==previous.branch||prior.workflow_id!==previous.workflowId||prior.event!=='push'||prior.run_attempt!==1||prior.status!=='completed'||prior.conclusion!=='success')fail('Rama o evidencia previa cambió');
 let s=await move(previous,'PREPARING',{executionId:randomUUID(),activityId:a.id,wbs:a.wbs,title:a.title,activityBase:head,commit:null,runId:null,conclusion:null,contractVerified:false,next:null,resolvedBlockers:a.resolvedBlockers||[],message:null,expiresAt:now()+ttl});
 requireAllowed(id);live.set(id,s.executionId);
 try{
 const paths=[...rule.required,...rule.optional];
 const context={projectId:id,edtSha:PILOT_EDT,repository:repo,branch:s.branch,base:head,wbs:a.wbs,paths,requiredPaths:rule.required,expiresAt:s.expiresAt,activity:a,methodology:plan.context.methodology,restrictions:[rule.instruction,'Un único commit directo sobre el SHA base indicado. Solo rutas autorizadas; todas las requiredPaths deben cambiar.','No modificar pruebas existentes, contratos, workflow, main ni desplegar. No iniciar otra tarea. Respetar confirmaciones GitHub.']};
 await revoke(id);if(!await current(s))fail('Solicitud cancelada');
 requireAllowed(id);const response=await bridge({action:'start',context});if(!await current(s)){await revoke(id);fail('Solicitud cancelada')}
 const ticket=record(response).ticket;if(typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))fail('MCP no confirmó la solicitud');
 s=await move(s,'WAITING_COMMIT');if(!await current(s))fail('Solicitud cancelada');tickets.set(id,ticket);schedule(id);return {runner:s,ticket};
 }catch(e){await cleanup(id,e);throw e}
 }
 async function prepareFirst(s:PilotRunnerState,a:ReturnType<typeof selectActivity>,plan:ReviewedPilotPlan):Promise<RunnerActionResponse>{
 const id=s.projectId,repo=s.repository,branch=s.branch,base=s.base;
 const context={projectId:id,edtSha:PILOT_EDT,repository:repo,branch,base:base,wbs:a.wbs,path:file,expiresAt:s.expiresAt,activity:a,methodology:plan.context.methodology,restrictions:['Un único commit directo sobre base exacta; solo packages/contracts/src/index.ts.','Exportar interfaces Task {id:string;title:string;completed:boolean}, CreateTaskDto {title:string} y preservar HealthResponse. Documentar trim y límite 120; validación runtime queda para API.','No alterar tests, CI, main ni desplegar. No iniciar otra actividad. Respetar confirmaciones GitHub.']};
 requireAllowed(id);const response=await bridge({action:'start',context});
 if(!await current(s)){await revoke(id);fail('Solicitud cancelada')}
 const ticket=record(response).ticket;if(typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))fail('MCP no confirmó la solicitud');
 s=await move(s,'WAITING_COMMIT');if(!await current(s))fail('Solicitud cancelada');tickets.set(id,ticket);schedule(id);return {runner:s,ticket};
 }
 async function start(project:ProjectDetail,config:Integrations):Promise<RunnerActionResponse>{
 const id=project.id;return runAction(id,async()=>{
 const previous=await actionState(id);if(previous&&!(sequence&&previous.phase==='NEXT_READY'))fail('Ya existe una ejecución o registro piloto. No se repite una publicación ambigua.');
 if(previous)return await continueTask(project,config,previous);
 const c=await context(id,config),a=selectActivity(c.project,c.config,c.plan);if(!c.plan?.plan||!config.github)fail('Plan no disponible o configuración modificada');const plan=c.plan as ReviewedPilotPlan,branch='experiment/taskflow-'+id,repo=config.github.repository,base=config.github.baseSha;
 const main=await api(repo,'branches/main');if(optionalRecord(main.commit).sha!==base)fail('main cambió desde la planificación');
 const workflow=await api(repo,'actions/workflows/'+config.github.workflow.id);if(workflow.path!=='.github/workflows/ci.yml'||workflow.state!=='active')fail('Workflow no disponible');
 if(closed)fail('Runner detenido');
 let s=await save(null,{projectId:id,executionId:randomUUID(),activityId:a.id,wbs:a.wbs,title:a.title,proposalHash:plan.plan.proposalHash,repository:repo,branch,base:base,workflowId:config.github.workflow.id,expiresAt:now()+ttl,phase:'PREPARING',audit:[{phase:'PREPARING',at:new Date(now()).toISOString()}]});
 requireAllowed(id);live.set(id,s.executionId);
 try{
 const rawRef=await gh(['api','repos/'+repo+'/git/refs','--method','POST','-f','ref=refs/heads/'+branch,'-f','sha='+base]);
 if(!await current(s))fail('Operación detenida; comprueba si se creó la rama');
 const ref=record(rawRef);if(ref.ref!=='refs/heads/'+branch||optionalRecord(ref.object).sha!==base)fail('Rama no confirmada');
 return await prepareFirst(s,a,plan);
 }catch(e){await cleanup(id,e);throw e}
 });
 }
 async function reviewDependencies(project:ProjectDetail,config:Integrations,request:ReviewDependenciesRequest){
 const id=project.id;return runAction(id,async()=>{
  const s=await read(id);
  if(s?.phase!=='HUMAN_REQUIRED'||!s.history?.length)fail('La revisión solo se permite en una pausa humana con evidencia previa.');
  const c=await verifyConfig(s,config);
  if(!request||Object.keys(request).length!==2||request.proposalHash!==s.proposalHash)fail('El plan cambió; vuelve a consultar el estado.');
  const newItems=validateDependencyReview(c.project,c.plan.plan,s.history,request.selections),existing=dependencyReview(s);
  if(newItems.some(n=>existing.some(r=>r.activityId===n.activityId&&r.index===n.index)))fail('Condición ya clasificada');
  const next=await move(s,'HUMAN_REQUIRED',{dependencyReview:{proposalHash:s.proposalHash,selections:[...existing,...newItems],reviewedAt:new Date(now()).toISOString()},message:'Clasificación de dependencias registrada. No se ha iniciado ningún turno.'});
  return projection(next);
 });
 }
 async function resume(project:ProjectDetail,config:Integrations):Promise<RunnerActionResponse>{
 const id=project.id;return runAction(id,async()=>{
 const old=await actionState(id);
 const resolved=await resolvedNext(old);
 if(resolved&&old){
  try{
   const previous=await move(old,'NEXT_READY',{resolvedBlockers:resolved.task.resolvedBlockers,message:'Reanudación explícita de dependencia satisfecha por CI previo.'});
   if(!await endSession(id)||!await revoke(id))fail('No se pudo revocar solicitud previa');
   requireAllowed(id);await bridge({action:'session-reset',projectId:id});
   if(!allowed(id)||(await read(id))?.phase!=='NEXT_READY')fail('Operación detenida');
   return await continueTask(project,config,previous);
  }catch(e){const latest=await read(id);if(allowed(id)&&latest?.phase==='NEXT_READY')await move(latest,'HUMAN_REQUIRED',{message:'Reanudación no confirmada: '+errorText(e).slice(0,150)},{terminal:true});throw e}
 }
 if(!old||!['INTERRUPTED','EXPIRED','STOPPED'].includes(old.phase)||old.commit||(!old.history?.length&&old.wbs!=='T01.001'))fail('No se puede reanudar este registro; inspecciona la evidencia.');
 const c=await verifyConfig(old,config);
 if(old.wbs==='T01.001'&&!old.history?.length){
  const plan=c.plan,a=selectActivity(c.project,c.config,plan);
  if(a.id!==old.activityId)fail('Actividad inicial no coincide');
  const main=await api(old.repository,'branches/main'),remote=await api(old.repository,'branches/'+encodeURIComponent(old.branch)),workflow=await api(old.repository,'actions/workflows/'+old.workflowId);
  if(!allowed(id)||!isDeepStrictEqual(await read(id),old))fail('Estado cambió durante reanudación');
  if(optionalRecord(main.commit).sha!==old.base||optionalRecord(remote.commit).sha!==old.base||workflow.path!=='.github/workflows/ci.yml'||workflow.state!=='active')fail('Rama o CI cambió; no se reemitirá la solicitud.');
  let s=await move(old,'PREPARING',{executionId:randomUUID(),expiresAt:now()+ttl,message:null,runId:null,conclusion:null,contractVerified:false});
  requireAllowed(id);live.set(id,s.executionId);
  try{
   if(!await endSession(id)||!await revoke(id))fail('No se pudo revocar solicitud previa');
   requireAllowed(id);await bridge({action:'session-reset',projectId:id});
   if(!await current(s))fail('Solicitud cancelada');
   await verifyConfig(s);
   return await prepareFirst(s,a,plan);
  }catch(e){await cleanup(id,e);throw e}
 }
 const last=history(old).at(-1),n=nextTask(c.project,c.plan.plan,history(old),dependencyReview(old));
 if(!last||n.phase!=='NEXT_READY'||n.task.id!==old.activityId||old.activityBase!==last.commit||last.conclusion!=='success')fail('No coincide la última actividad aprobada');
 const remote=await api(old.repository,'branches/'+encodeURIComponent(old.branch));
 if(optionalRecord(remote.commit).sha!==last.commit)fail('La rama cambió; no se reemitirá la solicitud.');
 const previous=await move(old,'NEXT_READY',{activityId:last.activityId,wbs:last.wbs,title:last.title,activityBase:last.base,commit:last.commit,runId:last.runId,conclusion:last.conclusion,contractVerified:last.contractVerified,next:{id:n.task.id,wbs:n.task.wbs,title:n.task.title},message:'Reanudación explícita tras comprobar rama sin cambios.'});
 await revoke(id);await bridge({action:'session-stop',projectId:id});requireAllowed(id);await bridge({action:'session-reset',projectId:id});
 return await continueTask(project,config,previous);
 });
 }
 function stopConfirmed(id:string){return drain.track(stopInternal(id))}
 async function stopInternal(id:string){
  invalidate(id);stopping.add(id);detach(id);
  const revoked=(async()=>{const a=await endSession(id),b=await revoke(id);return a&&b})();
  try{
   let result;
   try{result=await serialize(id,async()=>{
    const raw=await readRecord(id);if(!raw||!(active.has(raw.phase)||raw.phase==='NEXT_READY'||raw.phase==='COMPLETED'&&sequence))return raw;
    const s=pilotState(raw);
    return write(s,{...s,phase:'STOPPED',message:'Seguimiento cancelado. No revoca permisos de GitHub ni interrumpe un turno en curso.',audit:[...s.audit,{phase:'STOPPED',at:new Date(now()).toISOString()}]});
   });}finally{if(!await revoked)fail('Seguimiento local detenido; no se confirmó la revocación MCP. Detén también el componente en ChatGPT y comprueba la conexión.')}
   return result;
  }finally{stopping.delete(id)}
 }
 function close(){
  if(closing)return closing;
  closed=true;
  const ids=[...new Set([...live.keys(),...locks,...ticks,...queuedIds(),...stopping])];
  closing=(async()=>{
   const results=await Promise.allSettled(ids.map(id=>stopInternal(id)));
   await drain.wait();
   // A late bridge response may arrive after the first cancellation.
   const final=await Promise.all(ids.map(async id=>{const a=await endSession(id),b=await revoke(id);return a&&b}));
   tickets.clear();
   if(results.some(r=>r.status==='rejected')||final.some(x=>!x))fail('Cierre del piloto no confirmado');
  })();return closing;
 }
 async function getTicket(id:string){const raw=await readRecord(id);if(raw?.phase!=='WAITING_COMMIT')return undefined;const s=pilotState(raw);return !closed&&!stopping.has(id)&&live.get(id)===s.executionId&&typeof s.expiresAt==='number'&&now()<s.expiresAt?tickets.get(id):undefined}
 async function getSession(id:string):Promise<`${RunnerSessionPhase}`>{const raw=await readRecord(id);if(!raw||!active.has(raw.phase))return 'NONE';pilotState(raw);try{return sessionPhase(await bridge({action:'session-status',projectId:id}))}catch{return 'UNAVAILABLE'}}
 return {get,start,stop:stopConfirmed,stopConfirmed,resume,reviewDependencies,close,getTicket,getSession};
}
