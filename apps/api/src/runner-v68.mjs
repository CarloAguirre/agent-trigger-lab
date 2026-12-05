import {execFile} from 'node:child_process';
import {promisify,isDeepStrictEqual} from 'node:util';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createDrain} from './runner-drain.mjs';
import {createFileRunnerStore} from './project-runner.mjs';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
import {eligiblePilot,PILOT_EDT,pilotBase} from '../../../packages/contracts/src/pilot-targets.mjs';
import {validatePlan} from './planner.mjs';
import {stages,allowedChanges,nextTask,reviewableBlockers,validateDependencyReview} from '../../mcp/src/taskflow-scope.mjs';
const exec=promisify(execFile),file='packages/contracts/src/index.ts';
const active=new Set(['PREPARING','WAITING_COMMIT','WAITING_CI']);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const fail=m=>{throw Error(m)};
const ghDefault=async args=>JSON.parse((await exec('gh',args,{timeout:20000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'}})).stdout);
async function bridgeDefault(data){const r=await fetch('http://127.0.0.1:8788/activity-v68',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(5000)});if(!r.ok)fail('MCP no disponible');return r.json()}
export function verifyContracts(source){
 if(typeof source!=='string'||source.length>12000)return false;
 const f=ts.createSourceFile('index.ts',source,ts.ScriptTarget.ES2022,true);
 if(f.parseDiagnostics.length||f.statements.length!==3)return false;
 const expected={HealthResponse:{status:"'ok'"},Task:{id:'string',title:'string',completed:'boolean'},CreateTaskDto:{title:'string'}};
 const seen=new Set();
 for(const n of f.statements){
 if(!ts.isInterfaceDeclaration(n)||n.typeParameters||n.heritageClauses||n.modifiers?.length!==1||n.modifiers[0].kind!==ts.SyntaxKind.ExportKeyword)return false;
 const name=n.name.text,want=expected[name];if(!Object.hasOwn(expected,name)||seen.has(name)||n.members.length!==Object.keys(want).length)return false;
 seen.add(name);const fields=new Set();
 for(const m of n.members){if(!ts.isPropertySignature(m)||!ts.isIdentifier(m.name)||m.questionToken||m.modifiers?.length||!m.type||fields.has(m.name.text)||!Object.hasOwn(want,m.name.text))return false;fields.add(m.name.text);const type=m.type.getText(f).replace(/"/g,"'");if(type!==want[m.name.text])return false}
 }
 const comments=source.match(/\/\*\*[\s\S]*?\*\/|\/\/[^\r\n]*/g)||[];
 return comments.some(c=>/120/.test(c)&&/trim/i.test(c));
}
export function selectActivity(project,config,state){
 if(!eligiblePilot(project,config.github)||!config.github.permissions?.push||config.github.workflow?.path!=='.github/workflows/ci.yml'||!Number.isSafeInteger(config.github.workflow?.id))fail('Piloto limitado a TaskFlow y su CI original con permiso de escritura.');
 const c=state?.context,g=config.github;
 if(!state?.plan||!['AWAITING_REVIEW','PLAN_REVIEWED'].includes(state.phase)||c?.projectId!==project.id||c.edtSha!==PILOT_EDT||c.repository.name!==g.repository||c.repository.sha!==g.baseSha||c.repository.branch!=='main'||c.repository.workflow.id!==g.workflow.id||c.methodology.repository!==config.pstack?.repository||state.pstackRef!==config.pstack?.ref||state.chatUrl!==config.chat?.url)fail('Plan no disponible o configuración modificada');
 const checked=validatePlan(c,{contextHash:c.contextHash,activities:state.plan.activities});
 const a=checked.activities[0],original=project.activities.find(x=>x.id===a.id);
 if(original?.wbs!=='T01.001'||original.scope!=='DEVELOPMENT'||a.mode!=='AGENT'||a.dependencies.length||a.blockers.length)fail('Primera actividad no elegible; requiere revisión.');
 return {...a,wbs:original.wbs,title:original.title,description:original.description};
}
export function createRunner(root,{planner,projects,integrations,storage=createFileRunnerStore(root,1),loadContext,gh=ghDefault,bridge=bridgeDefault,now=Date.now,interval=5000,ttl=600000,sequence=false}){
 const timers=new Map(),locks=new Set(),live=new Map(),tickets=new Map(),ticks=new Set(),stopping=new Set(),generations=new Map(),queues=new Map();
 const operation=new AsyncLocalStorage(),drain=createDrain();let closed=false,closing;
 const generation=id=>generations.get(id)||0;
 const allowed=id=>{const op=operation.getStore();return !closed&&op?.id===id&&op.generation===generation(id)};
 const requireAllowed=id=>{if(!allowed(id))fail('Operación detenida')};
 const read=id=>storage.read(id);
 function serialize(id,fn){
  const pending=(queues.get(id)||Promise.resolve()).then(fn),tail=pending.catch(()=>{});
  queues.set(id,tail);void tail.then(()=>{if(queues.get(id)===tail)queues.delete(id)});return pending;
 }
 function save(previous,next,{terminal=false}={}){
  const id=next.projectId,op=operation.getStore();
  return serialize(id,async()=>{requireAllowed(id);return storage.write(previous,next,terminal?undefined:op?.fence)});
 }
 function move(s,phase,patch={},options){return save(s,{...s,...patch,phase,audit:[...s.audit,{phase,at:new Date(now()).toISOString()}]},options)}
 function busy(id){return locks.has(id)||live.has(id)||ticks.has(id)||stopping.has(id)}
 async function runAction(id,fn){
  if(closed||busy(id))fail('Operación en curso');
  locks.add(id);
  try{return await drain.track(operation.run({id,generation:generation(id)},async()=>{requireAllowed(id);return fn()}))}finally{locks.delete(id)}
 }
 async function context(id,expected){
  const c=loadContext?await loadContext(id):{project:await projects.get(id),config:await integrations.get(id),plan:await planner.get(id)};
  if(expected&&!isDeepStrictEqual(c.config,expected))fail('Configuración o plan cambió');
  const op=operation.getStore();if(op?.id===id){requireAllowed(id);op.fence=c.fence}
  return c;
 }
 function history(s){return s.history||[]}
 function completed(s){return {activityId:s.activityId,wbs:s.wbs,title:s.title,base:s.activityBase||s.base,commit:s.commit,runId:s.runId,conclusion:s.conclusion,contractVerified:s.contractVerified===true}}
 function dependencyReview(s){return s.dependencyReview?.proposalHash===s.proposalHash?s.dependencyReview.selections:[]}
 async function verifyConfig(s,expected){
  const c=await context(s.projectId,expected),a=selectActivity(c.project,c.config,c.plan),g=c.config.github;
  if(s.repository!==g.repository||s.base!==g.baseSha||s.branch!=='experiment/taskflow-'+s.projectId||(!sequence&&a.id!==s.activityId)||!c.plan.plan.activities.some(x=>x.id===s.activityId)||c.plan.plan.proposalHash!==s.proposalHash||g.workflow.id!==s.workflowId)fail('Configuración o plan cambió');
  return c;
 }
 async function resolvedNext(s){
  if(s?.phase!=='HUMAN_REQUIRED'||!s.next||!s.history?.length)return null;
  const c=await verifyConfig(s),last=s.history.at(-1);
  if(last.activityId!==s.activityId||last.commit!==s.commit||last.runId!==s.runId||last.conclusion!=='success'||s.conclusion!=='success')return null;
  const n=nextTask(c.project,c.plan.plan,s.history,dependencyReview(s));
  return n.phase==='NEXT_READY'&&n.task.id===s.next.id&&n.task.resolvedBlockers?.length?n:null;
 }
 async function queue(s){
  const c=await verifyConfig(s);
  const done=history(s).some(x=>x.activityId===s.activityId)?history(s):[...history(s),completed(s)];
  const n=nextTask(c.project,c.plan.plan,done,dependencyReview(s));
  return move(s,n.phase,{history:done,next:n.task?{id:n.task.id,wbs:n.task.wbs,title:n.task.title}:null,resolvedBlockers:n.task?.resolvedBlockers||[],message:n.message||(n.task?.resolvedBlockers?.length?'Dependencia técnica satisfecha por CI previo. Siguiente actividad preparada.':'Siguiente actividad seleccionada por dependencias. Inicia su turno explícito en ChatGPT.')});
 }
 async function projection(s){
  if(sequence&&s?.phase==='HUMAN_REQUIRED'){
   try{const c=await verifyConfig(s),n=await resolvedNext(s),reviewed=dependencyReview(s);
    const candidates=reviewableBlockers(c.project,c.plan.plan,s.history).filter(c=>!reviewed.some(r=>r.activityId===c.activityId&&r.index===c.index&&r.text===c.text));
    return {...s,reviewCandidates:candidates,canResumeDependency:!!n,resolvedBlockers:n?.task.resolvedBlockers||[]};
   }catch{}
  }
  return s;
 }
 async function actionState(id){
  let s=await read(id);requireAllowed(id);
  if(s&&active.has(s.phase)&&!live.has(id)){
   s=await move(s,'INTERRUPTED',{message:'Reinicio del backend. Seguimiento detenido; inspecciona la rama antes de otra operación.'},{terminal:true});
   if(!await endSession(id)||!await revoke(id))fail('No se pudo revocar solicitud previa');
  }
  if(sequence&&s?.phase==='COMPLETED'){try{s=await queue(s)}catch(e){s=await move(s,'BLOCKED',{message:String(e.message).slice(0,200)},{terminal:true})}}
  return s;
 }
 async function get(id){
  const s=await read(id);
  if(!closed&&!busy(id)&&s&&(active.has(s.phase)||sequence&&s.phase==='COMPLETED'))return runAction(id,async()=>projection(await actionState(id)));
  return projection(s);
 }
 function cancelTimer(id){if(timers.has(id))clearTimeout(timers.get(id));timers.delete(id)}
 function detach(id){cancelTimer(id);live.delete(id);tickets.delete(id)}
 async function endSession(id){try{await bridge({action:'session-stop',projectId:id});return true}catch{return false}}
 async function revoke(id){try{await bridge({action:'cancel',projectId:id});return true}catch{return false}}
 async function current(s){
  const id=s.projectId;if(!allowed(id)||live.get(id)!==s.executionId)return false;
  const latest=await read(id);return allowed(id)&&live.get(id)===s.executionId&&latest?.executionId===s.executionId&&active.has(latest.phase);
 }
 async function finish(s,phase,patch){
  const id=s.projectId;if(!await current(s))return read(id);
  try{return await move(s,phase,patch,{terminal:phase!=='COMPLETED'})}
  finally{detach(id);await endSession(id);await revoke(id)}
 }
 async function cleanup(id,error){
  try{const latest=await read(id);
   if(latest&&await current(latest))await finish(latest,'BLOCKED',{message:String(error.message).slice(0,200)});
   else if(allowed(id)&&['COMPLETED','NEXT_READY'].includes(latest?.phase))await move(latest,'BLOCKED',{message:String(error.message).slice(0,200)},{terminal:true});
  }finally{detach(id);await endSession(id);await revoke(id)}
 }
 const api=(repo,path)=>{if(!pilotBase(repo))fail('Repositorio fuera del piloto');return gh(['api','repos/'+repo+'/'+path])};
 async function tick(id){
 const s=await read(id);if(!s||!await current(s))return;
 try{
 if(now()>=s.expiresAt){await finish(s,'EXPIRED',{message:'Tiempo límite alcanzado. No se reintentará automáticamente.'});return}
 if(sequence){const session=await bridge({action:'session-status',projectId:id});if(!await current(s))return;if(['STOPPED','EXPIRED'].includes(session?.phase)){await finish(s,'STOPPED',{message:'Sesión de ChatGPT detenida o vencida.'});return}}
 await verifyConfig(s);
 const repo=s.repository,base=s.base;
 const main=await api(repo,'branches/main');if(!await current(s))return;if(main.commit?.sha!==base)fail('main cambió durante el piloto');
 const head=(await api(repo,'branches/'+encodeURIComponent(s.branch))).commit?.sha;if(!await current(s))return;
 if(!sha(head))fail('SHA de rama inválido');
 if(head===(s.activityBase||base)){if(s.commit)fail('La rama retrocedió');schedule(id);return}
 if(s.commit&&head!==s.commit)fail('La rama cambió después de detectar el commit');
 const commit=await api(repo,'commits/'+head);if(!await current(s))return;
 if(commit.sha!==head||commit.parents?.length!==1||commit.parents[0].sha!==(s.activityBase||base)||!allowedChanges(s.wbs,commit.files)||(s.wbs==='T01.001'&&commit.files[0].status!=='modified'))fail('Commit fuera del alcance autorizado o padre incorrecto');
 const content=await api(repo,'contents/'+file+'?ref='+head);if(!await current(s))return;
 if(content.encoding!=='base64'||typeof content.content!=='string'||(s.wbs==='T01.001'&&content.sha!==commit.files[0].sha)||!verifyContracts(Buffer.from(content.content,'base64').toString('utf8')))fail('Contratos no cumplen la comprobación independiente de tipos y documentación');
 tickets.delete(id);const waiting=s.commit?s:await move(s,'WAITING_CI',{commit:head,contractVerified:true});
 const response=await api(repo,'actions/workflows/'+s.workflowId+'/runs?event=push&head_sha='+head+'&branch='+encodeURIComponent(s.branch)+'&per_page=10');if(!await current(s))return;
 const runs=(response.workflow_runs||[]).filter(r=>r.head_sha===head&&r.head_branch===s.branch&&r.workflow_id===s.workflowId&&r.event==='push');
 if(runs.length>1||runs.some(r=>r.run_attempt!==1)||waiting.runId&&runs.length&&waiting.runId!==String(runs[0].id))fail('Ejecución CI ambigua o reejecutada');
 if(!runs.length){schedule(id);return}
 const r=runs[0],runId=String(r.id);if(!/^\d+$/.test(runId))fail('Run inválido');
 const observed=waiting.runId?waiting:await move(waiting,'WAITING_CI',{runId});
 if(r.status!=='completed'){schedule(id);return}
 if(r.conclusion!=='success'){await finish(observed,'CI_FAILED',{conclusion:r.conclusion,message:'CI no aprobado. Se requiere diagnóstico; no se publica otra corrección automáticamente.'});return}
 const jobs=await api(repo,'actions/runs/'+runId+'/jobs?filter=latest');if(!await current(s))return;
 const checks=(jobs.jobs||[]).filter(j=>j.head_sha===head&&j.conclusion==='success'&&j.name==='validate'&&['Install','Build workspaces','Test'].every(n=>j.steps?.some(x=>x.name===n&&x.conclusion==='success')));
 if(checks.length!==1)fail('CI sin evidencia de compilación y pruebas esperadas');
 await verifyConfig(s);if(now()>=s.expiresAt)fail('Tiempo límite alcanzado antes de validar evidencia');
 const finalHead=await api(repo,'branches/'+encodeURIComponent(s.branch));if(!await current(s))return;if(finalHead.commit?.sha!==head)fail('La rama cambió antes de completar');
 const summary={conclusion:'success',message:'Contratos preservados, alcance y CI comprobados. Aceptación funcional final queda para QA.'};
 if(!sequence){await finish(observed,'COMPLETED',summary);return}
 const completedState=await move(observed,'COMPLETED',summary);detach(id);
 const next=await queue(completedState);
 await revoke(id);
 if(!allowed(id)||next.phase!=='NEXT_READY'||(await read(id))?.phase!=='NEXT_READY'){await endSession(id);return}
 const session=await bridge({action:'session-status',projectId:id});if(!allowed(id))return;
 if(['STOPPED','EXPIRED'].includes(session?.phase)){await stopConfirmed(id);return}
 const c=await verifyConfig(next);await continueTask(c.project,c.config,next);
 }catch(e){await cleanup(id,e)}
 }
 function schedule(id){cancelTimer(id);if(closed||!live.has(id))return;const op=operation.getStore();const t=setTimeout(()=>{timers.delete(id);ticks.add(id);void drain.track(operation.run(op,async()=>{try{await tick(id)}catch{detach(id);await endSession(id);await revoke(id)}finally{ticks.delete(id)}}))},interval);t.unref?.();timers.set(id,t)}
 async function continueTask(project,config,previous){
 const id=project.id,c=await verifyConfig(previous,config);const repo=previous.repository,base=previous.base;
 const plan=c.plan,n=nextTask(project,plan.plan,history(previous),dependencyReview(previous));
 if(n.phase!=='NEXT_READY'||n.task.id!==previous.next?.id)fail('No hay siguiente actividad elegible');
 const a=n.task,rule=stages[a.wbs],head=previous.commit;
 if(!sha(head)||previous.conclusion!=='success')fail('Evidencia previa incompleta');
 const main=await api(repo,'branches/main'),remote=await api(repo,'branches/'+encodeURIComponent(previous.branch)),prior=await api(repo,'actions/runs/'+previous.runId);
 if(!allowed(id)||(await read(id))?.phase!=='NEXT_READY')fail('Operación detenida');
 if(main.commit?.sha!==base||remote.commit?.sha!==head||prior.head_sha!==head||prior.head_branch!==previous.branch||prior.workflow_id!==previous.workflowId||prior.event!=='push'||prior.run_attempt!==1||prior.status!=='completed'||prior.conclusion!=='success')fail('Rama o evidencia previa cambió');
 let s=await move(previous,'PREPARING',{executionId:randomUUID(),activityId:a.id,wbs:a.wbs,title:a.title,activityBase:head,commit:null,runId:null,conclusion:null,contractVerified:false,next:null,resolvedBlockers:a.resolvedBlockers||[],message:null,expiresAt:now()+ttl});
 requireAllowed(id);live.set(id,s.executionId);
 try{
 const paths=[...rule.required,...rule.optional];
 const context={projectId:id,edtSha:PILOT_EDT,repository:repo,branch:s.branch,base:head,wbs:a.wbs,paths,requiredPaths:rule.required,expiresAt:s.expiresAt,activity:a,methodology:plan.context.methodology,restrictions:[rule.instruction,'Un único commit directo sobre el SHA base indicado. Solo rutas autorizadas; todas las requiredPaths deben cambiar.','No modificar pruebas existentes, contratos, workflow, main ni desplegar. No iniciar otra tarea. Respetar confirmaciones GitHub.']};
 await revoke(id);if(!await current(s))fail('Solicitud cancelada');
 requireAllowed(id);const {ticket}=await bridge({action:'start',context});if(!await current(s)){await revoke(id);fail('Solicitud cancelada')}
 if(typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))fail('MCP no confirmó la solicitud');
 s=await move(s,'WAITING_COMMIT');if(!await current(s))fail('Solicitud cancelada');tickets.set(id,ticket);schedule(id);return {runner:s,ticket};
 }catch(e){await cleanup(id,e);throw e}
 }
 async function prepareFirst(s,a,plan){
 const id=s.projectId,repo=s.repository,branch=s.branch,base=s.base;
 const context={projectId:id,edtSha:PILOT_EDT,repository:repo,branch,base:base,wbs:a.wbs,path:file,expiresAt:s.expiresAt,activity:a,methodology:plan.context.methodology,restrictions:['Un único commit directo sobre base exacta; solo packages/contracts/src/index.ts.','Exportar interfaces Task {id:string;title:string;completed:boolean}, CreateTaskDto {title:string} y preservar HealthResponse. Documentar trim y límite 120; validación runtime queda para API.','No alterar tests, CI, main ni desplegar. No iniciar otra actividad. Respetar confirmaciones GitHub.']};
 requireAllowed(id);const {ticket}=await bridge({action:'start',context});
 if(!await current(s)){await revoke(id);fail('Solicitud cancelada')}
 if(typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))fail('MCP no confirmó la solicitud');
 s=await move(s,'WAITING_COMMIT');if(!await current(s))fail('Solicitud cancelada');tickets.set(id,ticket);schedule(id);return {runner:s,ticket};
 }
 async function start(project,config){
 const id=project.id;return runAction(id,async()=>{
 const previous=await actionState(id);if(previous&&!(sequence&&previous.phase==='NEXT_READY'))fail('Ya existe una ejecución o registro piloto. No se repite una publicación ambigua.');
 if(previous)return await continueTask(project,config,previous);
 const c=await context(id,config),plan=c.plan,a=selectActivity(c.project,c.config,plan),branch='experiment/taskflow-'+id,repo=config.github.repository,base=config.github.baseSha;
 const main=await api(repo,'branches/main');if(main.commit?.sha!==base)fail('main cambió desde la planificación');
 const workflow=await api(repo,'actions/workflows/'+config.github.workflow.id);if(workflow.path!=='.github/workflows/ci.yml'||workflow.state!=='active')fail('Workflow no disponible');
 if(closed)fail('Runner detenido');
 let s=await save(null,{projectId:id,executionId:randomUUID(),activityId:a.id,wbs:a.wbs,title:a.title,proposalHash:plan.plan.proposalHash,repository:repo,branch,base:base,workflowId:config.github.workflow.id,expiresAt:now()+ttl,phase:'PREPARING',audit:[{phase:'PREPARING',at:new Date(now()).toISOString()}]});
 requireAllowed(id);live.set(id,s.executionId);
 try{
 const ref=await gh(['api','repos/'+repo+'/git/refs','--method','POST','-f','ref=refs/heads/'+branch,'-f','sha='+base]);
 if(!await current(s))fail('Operación detenida; comprueba si se creó la rama');
 if(ref.ref!=='refs/heads/'+branch||ref.object?.sha!==base)fail('Rama no confirmada');
 return await prepareFirst(s,a,plan);
 }catch(e){await cleanup(id,e);throw e}
 });
 }
 async function reviewDependencies(project,config,request){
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
 async function resume(project,config){
 const id=project.id;return runAction(id,async()=>{
 const old=await actionState(id);
 const resolved=await resolvedNext(old);
 if(resolved){
  try{
   const previous=await move(old,'NEXT_READY',{resolvedBlockers:resolved.task.resolvedBlockers,message:'Reanudación explícita de dependencia satisfecha por CI previo.'});
   if(!await endSession(id)||!await revoke(id))fail('No se pudo revocar solicitud previa');
   requireAllowed(id);await bridge({action:'session-reset',projectId:id});
   if(!allowed(id)||(await read(id))?.phase!=='NEXT_READY')fail('Operación detenida');
   return await continueTask(project,config,previous);
  }catch(e){const latest=await read(id);if(allowed(id)&&latest?.phase==='NEXT_READY')await move(latest,'HUMAN_REQUIRED',{message:'Reanudación no confirmada: '+String(e.message).slice(0,150)},{terminal:true});throw e}
 }
 if(!old||!['INTERRUPTED','EXPIRED','STOPPED'].includes(old.phase)||old.commit||(!old.history?.length&&old.wbs!=='T01.001'))fail('No se puede reanudar este registro; inspecciona la evidencia.');
 const c=await verifyConfig(old,config);
 if(old.wbs==='T01.001'&&!old.history?.length){
  const plan=c.plan,a=selectActivity(c.project,c.config,plan);
  if(a.id!==old.activityId)fail('Actividad inicial no coincide');
  const main=await api(old.repository,'branches/main'),remote=await api(old.repository,'branches/'+encodeURIComponent(old.branch)),workflow=await api(old.repository,'actions/workflows/'+old.workflowId);
  if(!allowed(id)||!isDeepStrictEqual(await read(id),old))fail('Estado cambió durante reanudación');
  if(main.commit?.sha!==old.base||remote.commit?.sha!==old.base||workflow.path!=='.github/workflows/ci.yml'||workflow.state!=='active')fail('Rama o CI cambió; no se reemitirá la solicitud.');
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
 const last=old.history.at(-1),n=nextTask(c.project,c.plan.plan,old.history,dependencyReview(old));
 if(n.phase!=='NEXT_READY'||n.task.id!==old.activityId||old.activityBase!==last.commit||last.conclusion!=='success')fail('No coincide la última actividad aprobada');
 const remote=await api(old.repository,'branches/'+encodeURIComponent(old.branch));
 if(remote.commit?.sha!==last.commit)fail('La rama cambió; no se reemitirá la solicitud.');
 const previous=await move(old,'NEXT_READY',{activityId:last.activityId,wbs:last.wbs,title:last.title,activityBase:last.base,commit:last.commit,runId:last.runId,conclusion:last.conclusion,contractVerified:last.contractVerified,next:{id:n.task.id,wbs:n.task.wbs,title:n.task.title},message:'Reanudación explícita tras comprobar rama sin cambios.'});
 await revoke(id);await bridge({action:'session-stop',projectId:id});requireAllowed(id);await bridge({action:'session-reset',projectId:id});
 return await continueTask(project,config,previous);
 });
 }
 function stopConfirmed(id){return drain.track(stopInternal(id))}
 async function stopInternal(id){
  generations.set(id,generation(id)+1);stopping.add(id);detach(id);
  const revoked=(async()=>{const a=await endSession(id),b=await revoke(id);return a&&b})();
  try{
   let result;
   try{result=await serialize(id,async()=>{
    const s=await read(id);if(!s||!(active.has(s.phase)||s.phase==='NEXT_READY'||s.phase==='COMPLETED'&&sequence))return s;
    return storage.write(s,{...s,phase:'STOPPED',message:'Seguimiento cancelado. No revoca permisos de GitHub ni interrumpe un turno en curso.',audit:[...s.audit,{phase:'STOPPED',at:new Date(now()).toISOString()}]});
   });}finally{if(!await revoked)fail('Seguimiento local detenido; no se confirmó la revocación MCP. Detén también el componente en ChatGPT y comprueba la conexión.')}
   return result;
  }finally{stopping.delete(id)}
 }
 function close(){
  if(closing)return closing;
  closed=true;
  const ids=[...new Set([...live.keys(),...locks,...ticks,...queues.keys(),...stopping])];
  closing=(async()=>{
   const results=await Promise.allSettled(ids.map(id=>stopInternal(id)));
   await drain.wait();
   // A late bridge response may arrive after the first cancellation.
   const final=await Promise.all(ids.map(async id=>{const a=await endSession(id),b=await revoke(id);return a&&b}));
   tickets.clear();
   if(results.some(r=>r.status==='rejected')||final.some(x=>!x))fail('Cierre del piloto no confirmado');
  })();return closing;
 }
 async function getTicket(id){const s=await read(id);return !closed&&!stopping.has(id)&&live.get(id)===s?.executionId&&s?.phase==='WAITING_COMMIT'&&now()<s.expiresAt?tickets.get(id):undefined}
 async function getSession(id){if(!active.has((await read(id))?.phase))return 'NONE';try{return (await bridge({action:'session-status',projectId:id})).phase}catch{return 'UNAVAILABLE'}}
 return {get,start,stop:stopConfirmed,stopConfirmed,resume,reviewDependencies,close,getTicket,getSession};
}
