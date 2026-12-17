import {isDeepStrictEqual} from 'node:util';
import {createRunnerConcurrency} from '../infrastructure/runner-concurrency.js';
import {createDrain} from '../infrastructure/runner-drain.js';
import {runGithubCli as ghDefault,createActivityBridge} from '../infrastructure/runner-transport.js';
import {createFileRunnerStore} from '../repositories/file-runner.store.js';
import {randomUUID} from 'node:crypto';
import {createVerifiedDraftPr} from '../domain/integration-pr.js';
import {verifyRefs,verifyInitialRefs,verifyScopedCommit,selectCiRun,verifyCiJobs,verifyRepairRun} from '../domain/general-verification.js';
import {existingVerification,selectParallelWave,isRepository,isSha,validPaths,matchesClaudeLocalEvidence,validExecutionProfile,executionProfileOf,prototypeSourceAuthority,requiresVisualGate,validVisualEvidence,validPostgresEvidence,type ExecutionProfile} from '@agent/contracts';
import {verifyReviewedPlan,assertLocalCdPolicy,initialGeneralState,transitionGeneral,chooseGeneralActivity,remainingGeneralPlan,nextGeneralInfo as nextInfo,humanResolutionPatch} from '../domain/general-state.js';
import {workspaceView} from '@agent/contracts/workspace-view';
import {workspaceDetails,validWorkspaceDetails} from '@agent/contracts/workspace-details';
import type {ProjectDetail,Integrations,RunnerState,GeneralRunnerState,GeneralSelection,GeneralCiHistory,GeneralRepairEvidence,RunnerPhase,RunnerSessionInfo,ResolveHumanRequest,RunnerActionResponse} from '@agent/contracts';
import type {GeneralRunnerOptions,GeneralRunnerEngine} from '../ports/runner-ports.js';
import type {ReviewedPlannerState} from '../domain/general-state.js';
function fail(message:string):never{throw Error(message)}
const active=new Set<`${RunnerPhase}`>(['PREPARING','WAITING_COMMIT','WAITING_CI']);
type ExecutableTask=Extract<GeneralSelection,{phase:'NEXT_READY'}>['task'];
type ActivityState=GeneralRunnerState&{activityId:string;wbs:string;title:string;paths:string[];activityBase:string;expiresAt:number};
type Dict=Record<string,unknown>;
function object(value:unknown):Dict{
 if(!value||typeof value!=='object'||Array.isArray(value))fail('Respuesta externa inesperada');
 return value as Dict;
}
function generalState(s:RunnerState):GeneralRunnerState{
 // Store port is shared with schema 1. Validate engine identity and required
 // common fields, without rewriting the immutable persisted representation.
 if(s.schema!==2||typeof s.baseBranch!=='string'||typeof s.workflowPath!=='string'||!Number.isSafeInteger(s.workflowId)||!Array.isArray(s.history)||!Array.isArray(s.resolutions)||!Array.isArray(s.audit))fail('Estado de ejecución general inválido');
 return s as GeneralRunnerState;
}
function requireActivity(s:GeneralRunnerState):asserts s is ActivityState{
 if(typeof s.activityId!=='string'||typeof s.wbs!=='string'||typeof s.title!=='string'||!validPaths(s.paths)||!isSha(s.activityBase)||typeof s.expiresAt!=='number'||!Number.isFinite(s.expiresAt))fail('Estado de actividad inválido');
}
function sessionInfo(value:unknown):RunnerSessionInfo{
 const s=object(value);
 if(s.phase!=='NONE'&&s.phase!=='ACTIVE'&&s.phase!=='STOPPED'&&s.phase!=='EXPIRED'&&s.phase!=='UNAVAILABLE')fail('Estado de sesión MCP inválido');
 if(s.busy!==undefined&&typeof s.busy!=='boolean'||s.authorizationPending!==undefined&&typeof s.authorizationPending!=='boolean')fail('Estado de sesión MCP inválido');
 return s as unknown as RunnerSessionInfo;
}
// Capture only the existing non-secret observation projection at shutdown.
function shutdownObservation(v:unknown){
 if(!v||typeof v!=='object'||Array.isArray(v))return undefined;
 const o=v as Dict,{schema,startedAt,requests,claimed,bytes,estimatedTokens,warningThreshold,warning,method}=o;
 if(schema!==1||!(typeof startedAt==='number'&&Number.isFinite(startedAt)||typeof startedAt==='string'&&Number.isFinite(Date.parse(startedAt)))||![requests,claimed,bytes,estimatedTokens,warningThreshold].every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0)||typeof warning!=='boolean'||method!=='utf8-json-bytes-divided-by-four')return undefined;
 return {schema,startedAt,requests,claimed,bytes,estimatedTokens,warningThreshold,warning,method};
}
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
const bridgeDefault=createActivityBridge(fetch,'Canal MCP no disponible');
export function createProjectRunner(root:string,{planner,projects,integrations,storage=createFileRunnerStore(root),loadContext,gh=ghDefault,bridge=bridgeDefault,now=Date.now,interval=5000,ttl=600000,localCd,claudeLocal,claudeDeadline,integrationPr,projectProfiles=false}:GeneralRunnerOptions):GeneralRunnerEngine{
 const live=new Map<string,string>(),timers=new Map<string,ReturnType<typeof setTimeout>>(),tickets=new Map<string,string>(),locks=new Set<string>(),ticks=new Set<string>(),stopping=new Set<string>();
 const drain=createDrain();let closed=false,closing:Promise<void>|undefined;
 const {operation,generation,invalidate,allowed,requireAllowed,serialize,queuedIds}=createRunnerConcurrency(()=>closed);
 const read=async(id:string)=>{const s=await storage.read(id);return s?generalState(s):null};
 const write=async(previous:GeneralRunnerState|null,next:GeneralRunnerState,fence?:import('../ports/runner-ports.js').RunnerFence)=>generalState(await storage.write(previous,next,fence));
 const sessionStatus=async(id:string)=>sessionInfo(await bridge({action:'session-status',projectId:id}));
 async function save(previous:GeneralRunnerState|null,next:GeneralRunnerState,{unguarded=false}={}){
  const id=next.projectId,op=operation.getStore();
  return serialize(id,async()=>{
   requireAllowed(id);
   const result=await write(previous,next,unguarded?undefined:op?.fence);
   return result;
  });
 }
 function move(s:GeneralRunnerState,phase:`${RunnerPhase}`,patch:Partial<GeneralRunnerState>={},options?:{unguarded?:boolean}){return save(s,transitionGeneral(s,phase,patch,now),options)}
 async function get(id:string){
  return serialize(id,async()=>{
   const s=await read(id);
   if(s&&active.has(s.phase)&&!live.has(id)&&!locks.has(id)&&!stopping.has(id)){
    return write(s,{...s,phase:'INTERRUPTED',message:'Backend reiniciado. Reanuda para reconciliar la rama antes de emitir otra solicitud.',audit:[...s.audit,{phase:'INTERRUPTED',at:new Date(now()).toISOString()}]});
   }
   return s;
  });
 }
 async function runAction<T>(id:string,fn:()=>Promise<T>):Promise<T>{
  if(closed||locks.size||ticks.size||live.size||stopping.size)fail('Hay otra operación de ejecución activa');
  // Recover before acquiring the action lock, inside the same operation
  // reservation. A concurrent Stop invalidates this generation.
  locks.add(id);
  const op={id,generation:generation(id)};
  try{return await drain.track(operation.run(op,async()=>{requireAllowed(id);return fn()}))}finally{locks.delete(id)}
 }
 async function actionState(id:string){
  let s=await read(id);
  requireAllowed(id);
  if(s&&active.has(s.phase)&&!live.has(id))s=await move(s,'INTERRUPTED',{message:'Backend reiniciado. Reanuda para reconciliar la rama antes de emitir otra solicitud.'},{unguarded:true});
  return s;
 }
 async function check(project:ProjectDetail,config:Integrations,s:GeneralRunnerState|null){
  assertLocalCdPolicy(s,!!localCd);
  if(s&&s.claudeLocalRequired===true&&!claudeLocal)fail('Claude local no disponible');
  if(s&&s.integrationPrRequired===true&&!integrationPr)fail('Integración PR no disponible');
  if(!projectProfiles&&s&&(s.integrationPrRequired===true)!==!!integrationPr)fail('La autorización de PR borrador debe mantenerse durante la recuperación');
  if(!projectProfiles&&s&&(s.claudeLocalRequired===true)!==!!claudeLocal)fail('El modo de ejecución de este proyecto no puede cambiar durante la recuperación');
  const loaded:Awaited<ReturnType<NonNullable<GeneralRunnerOptions['loadContext']>>>=loadContext?await loadContext(project.id):{project:await projects.get(project.id),config:await integrations.get(project.id),plan:await planner.get(project.id)};
  requireAllowed(project.id);
  if(!isDeepStrictEqual(loaded.config,config)||loaded.project.id!==project.id||loaded.project.source.sha256!==project.source.sha256)fail('Configuración o proyecto cambió');
  const p=verifyReviewedPlan(project,config,loaded.plan,s);
  const op=operation.getStore();if(!op)fail('Operación detenida');op.fence=loaded.fence;
  return p;
 }
 async function checked(s:GeneralRunnerState){return check(await projects.get(s.projectId),await integrations.get(s.projectId),s)}
 const api=(repo:string,p:string)=>{if(!isRepository(repo))fail('Repositorio inválido');return gh(['api','repos/'+repo+'/'+p])};
 const ref=(s:GeneralRunnerState,name:string)=>api(s.repository,'branches/'+encodeURIComponent(name));
 function cancelTimer(id:string){const timer=timers.get(id);if(timer)clearTimeout(timer);timers.delete(id)}
 function detach(id:string){cancelTimer(id);live.delete(id);tickets.delete(id)}
 async function current(s:GeneralRunnerState){
  const id=s.projectId;if(!allowed(id)||live.get(id)!==s.executionId)return false;
  const stored=await read(id);return allowed(id)&&live.get(id)===s.executionId&&stored!==null&&stored.executionId===s.executionId&&active.has(stored.phase);
 }
 async function revoke(id:string,session=true){localCd?.cancel(id);let ok=true;if(session)try{await bridge({action:'session-stop',projectId:id})}catch{ok=false}try{await bridge({action:'cancel',projectId:id})}catch{ok=false}return ok}
 async function publishView(s:GeneralRunnerState,p?:ReviewedPlannerState){try{const plan=p?.plan||(await planner.get(s.projectId))?.plan;if(plan&&plan.proposalHash===s.proposalHash)await bridge({action:'workspace-view',view:workspaceView(await projects.get(s.projectId),plan,s,now())})}catch{/* optional UI projection never grants permissions or blocks CI */}}
 async function finish(s:GeneralRunnerState,phase:`${RunnerPhase}`,patch:Partial<GeneralRunnerState>={}){if(!await current(s))return read(s.projectId);try{const done=await move(s,phase,patch,{unguarded:true});detach(s.projectId);await publishView(done);return done}finally{detach(s.projectId);await revoke(s.projectId)}}
 function schedule(id:string){cancelTimer(id);if(!closed&&live.has(id)){const op=operation.getStore();if(!op)fail('Operación detenida');const t=setTimeout(()=>{timers.delete(id);ticks.add(id);void drain.track(operation.run(op,async()=>{try{await tick(id)}catch{detach(id);await revoke(id)}finally{ticks.delete(id)}}))},interval);t.unref?.();timers.set(id,t)}}
 async function choose(s:GeneralRunnerState,p:ReviewedPlannerState){return chooseGeneralActivity(await projects.get(s.projectId),s,p)}
 async function checkRefs(s:GeneralRunnerState,expected?:string|null){const [base,work,w]=await Promise.all([ref(s,s.baseBranch),ref(s,s.branch),api(s.repository,'actions/workflows/'+s.workflowId)]);return verifyRefs(s,base,work,w,expected)}
 async function arm(s:GeneralRunnerState,a:ExecutableTask,p:ReviewedPlannerState){
  const id=s.projectId;
  if(!await current(s)||!validPaths(a.paths))fail('Actividad fuera del alcance revisado');requireActivity(s);
  const context={schema:2,projectId:id,edtSha:p.context.edtSha,proposalHash:s.proposalHash,repository:s.repository,branch:s.branch,base:s.activityBase,baseBranch:s.baseBranch,workflowId:s.workflowId,activityId:a.id,wbs:String(a.wbs||a.id),activity:a,paths:a.paths,maxActivities:p.plan.activities.filter(x=>x.mode==='AGENT'&&!s.history.some(y=>y.activityId===x.id)).length,...(s.claudeLocalRequired&&claudeDeadline?{executionMode:'CLAUDE'}:{}),expiresAt:s.expiresAt,methodology:p.context.methodology,...(s.repairEvidence?{repairEvidence:s.repairEvidence}:{}),restrictions:['Un único commit directo sobre el SHA base indicado. Solo archivos exactos revisados.','Preserva rama base, workflow, pruebas y datos. No despliegues ni debilites verificaciones. No ejecutes otra actividad. Respeta todas las confirmaciones del host y GitHub.','Si el alcance es insuficiente o surge un impedimento, detente e informa; no amplíes permisos.',prototypeSourceAuthority]};
  const parallel=s.parallelRequired===true?selectParallelWave(await projects.get(id),remainingGeneralPlan(s,p),s.history,s.maxAgents??1):[];
  if(parallel.length>1&&parallel[0].id!==a.id)fail('Parallel activity order differs from reviewed plan');
  const siblings=parallel.slice(1);
  // Preserve the existing bounded bridge envelope; omit siblings rather than
  // truncate activity acceptance criteria or change authorization.
  while(siblings.length&&Buffer.byteLength(JSON.stringify({...context,parallelActivities:siblings}))>19000)siblings.pop();
  const dispatchBase={...context,...(siblings.length?{parallelActivities:siblings}:{})};
  const technicalHistory=s.claudeLocalRequired?s.history.flatMap(h=>{const prior=p.plan.activities.find(x=>x.id===h.activityId);return h.conclusion==='success'&&prior?.mode==='AGENT'&&'paths' in prior?[{activityId:h.activityId,title:h.title,objective:prior.objective,base:h.base,commit:h.commit,paths:prior.paths}]:[]}):[];
  const dependencies=new Set(a.dependencies),ordered=[...technicalHistory].reverse().sort((x,y)=>Number(dependencies.has(y.activityId))-Number(dependencies.has(x.activityId)));
  // Optional hints never truncate the approved task or siblings.
  const hints:typeof technicalHistory=[];for(const hint of ordered)if(Buffer.byteLength(JSON.stringify({...dispatchBase,technicalHistory:[...hints,hint]}))<=19000)hints.push(hint);
  const dispatch={...dispatchBase,...(hints.length?{technicalHistory:hints}:{})};
  requireAllowed(id);const result=await bridge({action:'start',context:dispatch});if(!await current(s)){await revoke(id);fail('Solicitud cancelada')}
  const ticket=object(result).ticket;if(typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))fail('MCP no confirmó solicitud');
  const waiting=await move(s,'WAITING_COMMIT',{message:'Actividad reservada; esperando entrega del panel y commit verificable.'});await publishView(waiting,p);try{const details=workspaceDetails(await projects.get(id),p.plan,waiting);if(validWorkspaceDetails(details))await bridge({action:'workspace-details',details})}catch{/* optional view; never changes authorization */}if(!await current(waiting))fail('Solicitud cancelada');tickets.set(id,ticket);schedule(id);return {runner:waiting,ticket}
 }
 async function prepare(s:GeneralRunnerState,n:GeneralSelection,{reconcile=false}={}):Promise<RunnerActionResponse>{
  const stored=await read(s.projectId);if(closed||!stored||stored.phase!==s.phase||stored.executionId!==s.executionId)fail('Estado cambió antes de preparar');
  const p=await checked(s);if(n.phase!=='NEXT_READY'||!n.task)fail('No hay actividad ejecutable');
  const a=n.task,base=s.repairBase||s.lastCommit||s.base;
  const expiresAt=s.claudeLocalRequired&&claudeDeadline?await claudeDeadline(s):now()+ttl;
  if(!Number.isSafeInteger(expiresAt)||expiresAt<=now())fail('Autorización de ejecución vencida; reanuda explícitamente.');
  requireAllowed(s.projectId);
  const prepared=await move(s,'PREPARING',{executionId:randomUUID(),activityId:a.id,wbs:a.wbs,title:a.title,paths:a.paths,activityBase:base,commit:null,runId:null,conclusion:null,...(s.claudeLocalRequired?{claudeLocal:null}:{}),...(s.localCdRequired?{localCdRequired:true as const,localCd:null}:s.localCd!==undefined?{localCd:null}:{}),expiresAt,next:null,message:null,reconcileOnly:reconcile});
  requireAllowed(s.projectId);live.set(s.projectId,prepared.executionId);
  try{await checkRefs(prepared,reconcile?null:base);if(!await current(prepared))fail('Operación detenida');await checked(prepared);if(reconcile){const x=await move(prepared,'WAITING_COMMIT',{message:'Reconciliando commit existente; no se emite otro turno.'});schedule(s.projectId);return {runner:x}}return await arm(prepared,a,p)}
  catch(e){try{const latest=await read(s.projectId);if(latest&&await current(latest))await finish(latest,'BLOCKED',{message:errorText(e).slice(0,250)})}finally{detach(s.projectId);await revoke(s.projectId)}throw e}
 }
 async function advance(s:GeneralRunnerState):Promise<RunnerActionResponse>{
  const p=await checked(s),n=await choose(s,p);
  const agents=p.plan.activities.filter(a=>a.mode==='AGENT');
  if(s.integrationPrRequired&&!s.integrationPr&&agents.length>0&&agents.every(a=>s.history.some(h=>h.activityId===a.id&&h.conclusion==='success'))){
   if(!s.lastCommit)fail('No hay SHA final verificado para integración');
   if(s.lastCommit!==s.base){
   const assertCurrent=async()=>{requireAllowed(s.projectId);const currentState=await read(s.projectId);if(!currentState||currentState.phase!=='COMPLETED'||currentState.executionId!==s.executionId||currentState.lastCommit!==s.lastCommit)fail('Integración detenida o estado cambió');await checked(s);await checkRefs(s,s.lastCommit);requireAllowed(s.projectId)};
   const proof=await createVerifiedDraftPr(gh,{repository:s.repository,baseBranch:s.baseBranch,branch:s.branch,base:s.base,head:s.lastCommit,proposalHash:s.proposalHash,projectId:s.projectId},assertCurrent,now);
   await assertCurrent();s=await save(s,{...s,integrationPr:proof});
   }
  }
  const next=await move(s,n.phase,{next:nextInfo(n),message:n.message|| (n.phase==='PROJECT_COMPLETED'?'Todas las actividades registradas; revisa la evidencia funcional.':'Siguiente actividad lista.')});
  if(n.phase!=='NEXT_READY'){await publishView(next,p);await revoke(s.projectId);return {runner:next}}
  const session=await sessionStatus(s.projectId);
  if(!allowed(s.projectId)||(await read(s.projectId))?.phase!=='NEXT_READY')return {runner:await read(s.projectId)};
  if(session.phase!=='ACTIVE'||s.reconcileOnly){await revoke(s.projectId);return {runner:await move(next,'NEXT_READY',{message:'CI aprobado. Reanuda y autoriza una nueva sesión para continuar.'})}}
  return await prepare(next,n);
 }
 async function tick(id:string){
  const initial=await read(id);if(!initial||!await current(initial))return;let s=initial;
  try{
   requireActivity(s);const p=await checked(s),a=p.plan.activities.find(x=>x.id===s.activityId);if(!a||JSON.stringify('paths' in a?a.paths:undefined)!==JSON.stringify(s.paths))fail('Alcance cambió');
   const session=await sessionStatus(id);if(!await current(s))return;
   if(session.contextObservation&&JSON.stringify(session.contextObservation)!==JSON.stringify(s.contextObservation)){s=await save(s,{...s,contextObservation:session.contextObservation})}requireActivity(s);
   const head=await checkRefs(s);if(!await current(s))return;
   const original=(await projects.get(id)).activities.find(x=>x.id===s.activityId);
   const verification=s.claudeLocalRequired&&original?existingVerification({...a,description:original.description}):null;
   const sameScope=head===s.activityBase&&verification?{projectId:id,activityId:s.activityId,proposalHash:s.proposalHash,repository:s.repository,branch:s.branch,base:s.activityBase,commit:head,verificationOnly:true as const}:null;
   const sameProof=sameScope&&claudeLocal?await claudeLocal.check(sameScope):null;if(!await current(s))return;
   if(head===s.activityBase&&!sameProof){
    if(s.commit)fail('La rama retrocedió');
    if(s.reconcileOnly||['STOPPED','EXPIRED'].includes(session.phase)||now()>=s.expiresAt){const evidence=shutdownObservation(session.contextObservation);const reason=now()>=s.expiresAt?(evidence&&typeof evidence.claimed==='number'&&typeof evidence.requests==='number'&&evidence.claimed<evidence.requests?'DISPATCH_UNCONFIRMED: contexto no recuperado.':'COMMIT_TIMEOUT: sin commit verificable durante la autorización.'):(session.reason||session.phase);await finish(s,'STOPPED',{message:'Sin commit nuevo. Sesión detenida: '+reason+'. Reanuda explícitamente.'});return}
    schedule(id);return;
   }
   if(s.commit&&head!==s.commit)fail('La rama cambió durante CI');
   if(!sameProof){const c=await api(s.repository,'commits/'+head);if(!await current(s))return;verifyScopedCommit(s,head,c);}
   tickets.delete(id);const waiting=s.commit?s:await move(s,'WAITING_CI',{commit:head,message:sameProof?'SHA existente; verificando evidencia local.':'Commit localizado; verificando CI.'});
   await publishView(waiting,p);if(!await current(s))return;
   if(s.claudeLocalRequired){
    if(!claudeLocal)fail('Claude local no disponible');
    const scope=sameProof&&sameScope?sameScope:{projectId:id,activityId:s.activityId,proposalHash:s.proposalHash,repository:s.repository,branch:s.branch,base:s.activityBase,commit:head};
    const proof=sameProof??await claudeLocal.check(scope);if(!await current(s))return;
    if(!proof){if(now()>=s.expiresAt||s.reconcileOnly){await finish(waiting,'BLOCKED',{message:'Commit conservado; evidencia local exacta no disponible. Revisión requerida.'});return}schedule(id);return}
    if(!matchesClaudeLocalEvidence(proof,scope)||proof.completedAt>s.expiresAt||proof.completedAt>now())fail('Evidencia Claude local no corresponde al commit autorizado');
    const finalVisual=requiresVisualGate(p.context.repository.paths)&&p.plan.activities.filter(a=>a.mode==='AGENT'&&!s.history.some(h=>h.activityId===a.id&&h.conclusion==='success')).length===1;
    if(s.postgresRequired===true&&!validPostgresEvidence(proof.postgres))fail('Falta evidencia PostgreSQL del SHA definitivo');
    if(!s.postgresRequired&&proof.postgres!==undefined)fail('Evidencia PostgreSQL no autorizada');
    if((finalVisual||verification?.visual)&&!validVisualEvidence(proof.visual))fail('Falta evidencia Pixel Perfect del SHA definitivo');
    await checkRefs(s,head);if(!await current(s))return;await checked(s);
    const entry:GeneralCiHistory={activityId:s.activityId,wbs:s.wbs,title:s.title,base:s.activityBase,commit:head,runId:null,conclusion:'success',scopeVerified:true,claudeLocal:proof};
    const done=await move(waiting,'COMPLETED',{lastCommit:head,commit:head,runId:null,conclusion:'success',history:[...s.history,entry],claudeLocal:proof,message:proof.verificationOnly?'Validaciones explícitas aprobadas sobre el SHA existente; sin cambios ni commit adicional.':'Alcance, build y test locales verificados para el SHA publicado; aceptación funcional pendiente.'});
    detach(id);await publishView(done,p);await revoke(id,false);if((await read(id))?.phase==='COMPLETED'&&allowed(id))await advance(done);return;
   }
   const runs=await api(s.repository,'actions/workflows/'+s.workflowId+'/runs?event=push&head_sha='+head+'&branch='+encodeURIComponent(s.branch)+'&per_page=100');
   if(!await current(s))return;
   const r=selectCiRun(s,head,runs,waiting.runId);
   if(!r||r.status!=='completed'){if(now()>=s.expiresAt){await finish(waiting,'EXPIRED',{message:'Commit conservado; CI no terminó a tiempo. Reanuda para reconciliar, sin nuevo commit.'});return}schedule(id);return}
   const runId=String(r.id);if(!/^\d+$/.test(runId))fail('ID de CI inválido');
   const observed=await move(waiting,'WAITING_CI',{runId});await publishView(observed,p);if(!await current(s))return;
   if(r.conclusion!=='success'){if(r.conclusion!==null&&typeof r.conclusion!=='string')fail('Conclusión CI inválida');await finish(observed,'CI_FAILED',{conclusion:r.conclusion,message:'CI falló. Requiere diagnóstico; no se reintenta ni debilitan pruebas automáticamente.'});return}
   const j=await api(s.repository,'actions/runs/'+runId+'/jobs?filter=latest&per_page=100');if(!await current(s))return;
   verifyCiJobs(head,j);
   await checkRefs(s,head);if(!await current(s))return;await checked(s);
   let localEvidence:import('@agent/contracts').LocalCdEvidence|undefined;
   if(s.localCdRequired){
    if(!localCd)fail('CD local no disponible');
    const result=localCd.check({projectId:id,executionId:s.executionId,proposalHash:s.proposalHash,activityId:s.activityId,repository:s.repository,branch:s.branch,commit:head,runId,expiresAt:s.expiresAt});
    if(result.phase==='UNAVAILABLE'){await finish(observed,'BLOCKED',{conclusion:'success',message:'CD local no disponible o vencido; no se habilita otra actividad.'});return}
    if(result.phase==='PENDING'){
     const waitingLocal=observed.message==='CI aprobado; esperando validación CD local.'?observed:await move(observed,'WAITING_CI',{message:'CI aprobado; esperando validación CD local.',conclusion:'success'});
     await publishView(waitingLocal,p);schedule(id);return;
    }
    localEvidence=result.evidence;
    if(result.phase==='FAIL'){await finish(observed,'BLOCKED',{localCd:localEvidence,conclusion:'success',message:'Validación CD local fallida; requiere diagnóstico.'});return}
    await checkRefs(s,head);if(!await current(s))return;await checked(s);
   }
   const evidence:GeneralCiHistory={activityId:s.activityId,wbs:s.wbs,title:s.title,base:s.activityBase,commit:head,runId,conclusion:'success',scopeVerified:true,...(localEvidence?{localCd:localEvidence}:{}),...(s.repairEvidence?{repairOf:s.repairEvidence}: {})};
   const done=await move(observed,'COMPLETED',{lastCommit:head,repairBase:null,repairEvidence:null,commit:head,conclusion:'success',history:[...s.history,evidence],...(localEvidence?{localCd:localEvidence}:{}),message:localEvidence?'Alcance, CI y CD local verificados; aceptación funcional pendiente.':'Alcance y CI verificados; no equivale a aceptación funcional.'});
   detach(id);await publishView(done,p);await revoke(id,false);if((await read(id))?.phase!=='COMPLETED'||!allowed(id))return;await advance(done);
  }catch(e){try{const latest=await read(id);if(latest&&await current(latest))await finish(latest,'BLOCKED',{message:errorText(e).slice(0,250)});else if(latest?.phase==='COMPLETED'&&allowed(id)){await move(latest,'BLOCKED',{message:errorText(e).slice(0,250)},{unguarded:true});await revoke(id)}}finally{detach(id);await revoke(id)}}
 }
 async function start(project:ProjectDetail,config:Integrations,profile?:ExecutionProfile):Promise<RunnerActionResponse>{
  const id=project.id;return runAction(id,async()=>{
   const old=await actionState(id);if(old&&old.phase!=='NEXT_READY'&&old.phase!=='COMPLETED')fail('Usa reanudación o resolución del estado actual');
   if(profile&&(!projectProfiles||!validExecutionProfile(profile)||profile.agent==='CLAUDE'&&!claudeLocal||profile.localCd&&!localCd||profile.integrationPr&&!integrationPr))fail('Perfil no disponible');
   if(projectProfiles&&!old&&!profile)fail('Perfil requerido para nuevo proyecto');
   if(old&&profile&&!isDeepStrictEqual(executionProfileOf(old),profile))fail('Perfil del proyecto inmutable');
   const selected:ExecutionProfile=old?executionProfileOf(old):profile??{agent:claudeLocal?'CLAUDE':'DESKTOP',localCd:!!localCd,integrationPr:!!integrationPr};
   const p=await check(project,config,old),g=config.github;if(!g)fail('Configuración GitHub inválida');
   if(old){const session=await sessionStatus(id);if(session.busy)fail('Existe otra sesión MCP activa');if(!await revoke(id))fail('No se confirmó revocación MCP');requireAllowed(id);await bridge({action:'session-reset',projectId:id});const n=await choose(old,p);if(n.phase!=='NEXT_READY')return {runner:await move(old,n.phase,{next:nextInfo(n),message:n.message})};return await prepare(old,n)}
   const status=await sessionStatus(id);if(status.busy||status.phase==='ACTIVE')fail('Existe otra sesión MCP activa');
   const branch='experiment/project-'+id;
   if(g.branch===branch)fail('La rama de trabajo coincide con la base');
   const [base,workflow]=await Promise.all([api(g.repository,'branches/'+encodeURIComponent(g.branch)),api(g.repository,'actions/workflows/'+g.workflow.id)]);
   verifyInitialRefs({base:g.baseSha,workflowPath:g.workflow.path},base,workflow);
   let s=await save(null,{...initialGeneralState(project,g,p.plan.proposalHash,randomUUID(),now),...(selected.localCd?{localCdRequired:true as const}:{}),...(selected.agent==='CLAUDE'?{claudeLocalRequired:true as const}:{}),...(selected.integrationPr?{integrationPrRequired:true as const}:{}),...(selected.maxAgents?{maxAgents:selected.maxAgents}:{}),...(selected.efficiency?{efficiency:selected.efficiency}:{}),...(selected.postgres?{postgresRequired:true as const}:{}),...(selected.parallel?{parallelRequired:true as const}:{})});
   requireAllowed(id);live.set(id,s.executionId);
   try{
    const r=await gh(['api','repos/'+g.repository+'/git/refs','--method','POST','-f','ref=refs/heads/'+branch,'-f','sha='+g.baseSha]);
    if(!await current(s))fail('Operación detenida');const created=object(r);if(created.ref!=='refs/heads/'+branch||object(created.object).sha!==g.baseSha)fail('Rama no confirmada');
    s=await move(s,'NEXT_READY',{lastCommit:g.baseSha});detach(id);const n=await choose(s,p);
    if(n.phase!=='NEXT_READY')return {runner:await move(s,n.phase,{next:nextInfo(n),message:n.message})};
    return await prepare(s,n);
   }catch(e){if(await current(s))await finish(s,'BLOCKED',{message:'No se confirmó creación de rama. Inspecciona GitHub; no se reintentará automáticamente.'});throw e}
  });
 }
 async function resume(project:ProjectDetail,config:Integrations):Promise<RunnerActionResponse>{
  const id=project.id;return runAction(id,async()=>{
   const s=await actionState(id);if(!s||!['STOPPED','EXPIRED','INTERRUPTED'].includes(s.phase))fail('Estado no reanudable sin revisión');
   const p=await check(project,config,s),n=await choose(s,p);if(n.phase!=='NEXT_READY'||s.activityId&&!s.history.some(x=>x.activityId===s.activityId)&&s.activityId!==n.task.id)fail('Actividad ya no coincide con el plan');
   const session=await sessionStatus(id);if(session.busy)fail('Existe otra sesión MCP activa');if(!await revoke(id))fail('No se confirmó revocación MCP');requireAllowed(id);await bridge({action:'session-reset',projectId:id});
   const head=await checkRefs(s),expected=s.repairBase||s.lastCommit||s.base;
   if((await read(id))?.phase!==s.phase||closed)fail('Estado cambió');
   return await prepare(s,n,{reconcile:head!==expected});
  });
 }
 async function repair(project:ProjectDetail,config:Integrations):Promise<RunnerActionResponse>{
  const id=project.id;return runAction(id,async()=>{
   const s=await actionState(id);if(s?.phase!=='CI_FAILED'||!isSha(s.commit)||typeof s.runId!=='string'||!/^\d+$/.test(s.runId)||typeof s.activityId!=='string'||(s.repairAttempts||[]).filter(x=>x.activityId===s.activityId).length>=2)fail('No hay fallo de CI reparable o se alcanzó el máximo de intentos de esta actividad');
   const p=await check(project,config,s),n=await choose(s,p);if(n.phase!=='NEXT_READY'||n.task.id!==s.activityId)fail('Actividad fuera del plan');
   const session=await sessionStatus(id);if(session.busy)fail('Existe otra sesión MCP activa');
   const [head,run]=await Promise.all([checkRefs(s,s.commit),api(s.repository,'actions/runs/'+s.runId)]);
   verifyRepairRun(s,head,s.commit,run);
   if((await read(id))?.phase!=='CI_FAILED'||closed)fail('Estado cambió');
   if(!await revoke(id))fail('No se confirmó revocación MCP');requireAllowed(id);await bridge({action:'session-reset',projectId:id});
   if((await read(id))?.phase!=='CI_FAILED'||closed)fail('Estado cambió');
   const evidence:GeneralRepairEvidence={activityId:s.activityId,commit:head,runId:s.runId,conclusion:'failure',at:new Date(now()).toISOString()};
   const next=await move(s,'NEXT_READY',{repairBase:head,repairEvidence:evidence,repairAttempts:[...(s.repairAttempts||[]),evidence],message:'Reparación explícita de CI; mismo alcance autorizado.'});
   return await prepare(next,n);
  });
 }
 function stopConfirmed(id:string){return drain.track(stopInternal(id))}
 async function stopInternal(id:string){
  invalidate(id);stopping.add(id);detach(id);
  try{
   // Revoke immediately, even if a DB write or external call is still in flight.
   const revoked=revoke(id);
   let result;
   try{result=await serialize(id,async()=>{
    const s=await read(id);
    if(!s||!(active.has(s.phase)||s.phase==='NEXT_READY'||s.phase==='COMPLETED'))return s;
    return write(s,{...s,phase:'STOPPED',message:'Sesión detenida por una solicitud de revocación. Puede ser manual o por fallo del panel. No cancela un turno o commit ya iniciado.',audit:[...s.audit,{phase:'STOPPED',at:new Date(now()).toISOString()}]});
   });}finally{if(!await revoked)fail('Seguimiento detenido; revocación MCP no confirmada. Detén también el componente.')}
   if(result)await publishView(result);return result;
  }finally{stopping.delete(id)}
 }
 async function resolveHuman(project:ProjectDetail,config:Integrations,d:ResolveHumanRequest){
  const id=project.id;return runAction(id,async()=>{
  const s=await actionState(id);if(s?.phase!=='HUMAN_REQUIRED')fail('No hay intervención pendiente');
  const p=await check(project,config,s),n=await choose(s,p),a=n.task;
  if(!a||d?.proposalHash!==s.proposalHash||d.activityId!==a.id||typeof d.evidence!=='string'||!d.evidence.trim()||d.evidence.length>2000||Object.keys(d).length!==3)fail('Evidencia o actividad inválida');
   await checkRefs(s,s.lastCommit||s.base);if((await read(id))?.phase!=='HUMAN_REQUIRED')fail('Estado cambió');
   const patch=humanResolutionPatch(s,p,a,d,now);
   const resolved=await move(s,'COMPLETED',patch),next=await choose(resolved,p);
   return move(resolved,next.phase,{next:nextInfo(next),message:next.message||'Intervención registrada. Presiona Play para continuar.'});
  });
 }
 async function getTicket(id:string){const s=await read(id);return !closed&&!stopping.has(id)&&live.get(id)===s?.executionId&&s?.phase==='WAITING_COMMIT'&&typeof s.expiresAt==='number'&&now()<s.expiresAt?tickets.get(id):undefined}
 async function getSession(id:string):Promise<RunnerSessionInfo>{try{return await sessionStatus(id)}catch{return {phase:'UNAVAILABLE'}}}
 function close(){
  if(closing)return closing;
  closed=true;
  const ids=new Set([...live.keys(),...locks,...ticks,...queuedIds(),...stopping]);
  const initial=[...ids].map(async id=>{
   invalidate(id);detach(id);
   try{await serialize(id,async()=>{
    const s=await read(id);if(s&&active.has(s.phase)){
     let observation:ReturnType<typeof shutdownObservation>;
     try{observation=shutdownObservation((await sessionStatus(id)).contextObservation)}catch{/* preserve last persisted observation */}
     await write(s,{...s,...(observation?{contextObservation:observation}:{}),phase:'INTERRUPTED',message:'Backend detenido. Reanuda para reconciliar.',audit:[...s.audit,{phase:'INTERRUPTED',at:new Date(now()).toISOString()}]});
    }
   })}finally{await revoke(id)}
  });
  closing=(async()=>{
   const results=await Promise.allSettled(initial);
   await drain.wait();
   const final=await Promise.all([...ids].map(id=>revoke(id)));
   if(results.some(r=>r.status==='rejected')||final.some(x=>!x))fail('Cierre de ejecución no confirmado');
  })();return closing;
 }
 return {get,start,resume,repair,stopConfirmed,resolveHuman,getTicket,getSession,close};
}
