import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {projectEligible,isRepository,isProjectId,isSha,validPaths,genericChanges,selectGeneral} from '../../../packages/contracts/src/project-policy.mjs';
import {validatePlan} from './planner.mjs';
import {workspaceView} from '../../../packages/contracts/src/workspace-view.mjs';
import {workspaceDetails,validWorkspaceDetails} from '../../../packages/contracts/src/workspace-details.mjs';
const exec=promisify(execFile),fail=m=>{throw Error(m)},active=new Set(['PREPARING','WAITING_COMMIT','WAITING_CI']);
const ghDefault=async a=>JSON.parse((await exec('gh',a,{timeout:20000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'}})).stdout);
async function bridgeDefault(d){const r=await fetch('http://127.0.0.1:8788/'+(d.action==='workspace-details'?'workspace-details':'activity-v68'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d),signal:AbortSignal.timeout(5000)});if(!r.ok)fail('Canal MCP no disponible');return r.json()}
const nextInfo=n=>n.task?{id:n.task.id,wbs:n.task.wbs,title:n.task.title,mode:n.task.mode,blockers:n.task.blockers}:null;
export function createProjectRunner(root,{planner,projects,integrations,gh=ghDefault,bridge=bridgeDefault,now=Date.now,interval=5000,ttl=600000}){
 const dir=join(root,'runner-v7'),live=new Map(),timers=new Map(),tickets=new Map(),locks=new Set();let closed=false;
 const path=id=>{if(!isProjectId(id))fail('Proyecto inválido');return join(dir,id+'.json')};
 function read(id){try{return JSON.parse(readFileSync(path(id),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}}
 function save(s){mkdirSync(dir,{recursive:true,mode:0o700});const p=path(s.projectId),tmp=p+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(s,null,2),{mode:0o600,flag:'wx'});renameSync(tmp,p);return s}
 function move(s,phase,patch={}){return save({...s,...patch,phase,audit:[...s.audit,{phase,at:new Date(now()).toISOString()}]})}
 function get(id){const s=read(id);if(s&&active.has(s.phase)&&!live.has(id))return move(s,'INTERRUPTED',{message:'Backend reiniciado. Reanuda para reconciliar la rama antes de emitir otra solicitud.'});return s}
 function check(project,config,s){
  const p=planner.get(project.id),g=config.github,c=p?.context;
  if(!projectEligible(project,g)||!g.permissions?.push||c?.schema!==2||p.phase!=='PLAN_REVIEWED'||!p.plan||c.projectId!==project.id||c.edtSha!==project.source.sha256||c.repository.name!==g.repository||c.repository.branch!==g.branch||c.repository.sha!==g.baseSha||c.repository.workflow.id!==g.workflow.id||c.repository.workflow.path!==g.workflow.path||p.pstackRef!==config.pstack?.ref||c.methodology.repository!==config.pstack?.repository)fail('Plan no revisado, permisos insuficientes o configuración modificada');
  validatePlan(c,{contextHash:c.contextHash,activities:p.plan.activities});
  if(s&&(s.repository!==g.repository||s.baseBranch!==g.branch||s.base!==g.baseSha||s.workflowId!==g.workflow.id||s.workflowPath!==g.workflow.path||s.branch!=='experiment/project-'+project.id||s.proposalHash!==p.plan.proposalHash))fail('Configuración o plan cambió; no se reanudará');
  return p;
 }
 function checked(s){return check(projects.get(s.projectId),integrations.get(s.projectId),s)}
 const api=(repo,p)=>{if(!isRepository(repo))fail('Repositorio inválido');return gh(['api','repos/'+repo+'/'+p])};
 const ref=(s,name)=>api(s.repository,'branches/'+encodeURIComponent(name));
 function cancelTimer(id){if(timers.has(id))clearTimeout(timers.get(id));timers.delete(id)}
 function detach(id){cancelTimer(id);live.delete(id);tickets.delete(id)}
 function current(s){return !closed&&live.get(s.projectId)===s.executionId&&active.has(read(s.projectId)?.phase)}
 async function revoke(id,session=true){let ok=true;if(session)try{await bridge({action:'session-stop',projectId:id})}catch{ok=false}try{await bridge({action:'cancel',projectId:id})}catch{ok=false}return ok}
 async function publishView(s,p){try{const plan=p?.plan||planner.get(s.projectId)?.plan;if(plan&&plan.proposalHash===s.proposalHash)await bridge({action:'workspace-view',view:workspaceView(projects.get(s.projectId),plan,s,now())})}catch{/* optional UI projection never grants permissions or blocks CI */}}
 async function finish(s,phase,patch={}){if(!current(s))return read(s.projectId);detach(s.projectId);const done=move(s,phase,patch);await publishView(done);await revoke(s.projectId);return done}
 function schedule(id){cancelTimer(id);if(!closed&&live.has(id)){const t=setTimeout(()=>{timers.delete(id);void tick(id)},interval);t.unref?.();timers.set(id,t)}}
 function remainingPlan(s,p){return {...p.plan,activities:p.plan.activities.map(a=>({...a,blockers:a.blockers.filter((_,i)=>!s.resolutions?.some(r=>r.activityId===a.id&&r.index===i&&r.text===a.blockers[i]))}))}}
 function choose(s,p){return selectGeneral(projects.get(s.projectId),remainingPlan(s,p),s.history)}
 async function checkRefs(s,expected){const [base,work,w]=await Promise.all([ref(s,s.baseBranch),ref(s,s.branch),api(s.repository,'actions/workflows/'+s.workflowId)]);if(base.commit?.sha!==s.base||!isSha(work.commit?.sha)||w.path!==s.workflowPath||w.state!=='active'||expected&&work.commit.sha!==expected)fail('Rama base, rama de trabajo o workflow cambió');return work.commit.sha}
 async function arm(s,a,p){
  const id=s.projectId;
  if(!current(s)||!validPaths(a.paths))fail('Actividad fuera del alcance revisado');
  const context={schema:2,projectId:id,edtSha:p.context.edtSha,proposalHash:s.proposalHash,repository:s.repository,branch:s.branch,base:s.activityBase,baseBranch:s.baseBranch,workflowId:s.workflowId,activityId:a.id,wbs:String(a.wbs||a.id),activity:a,paths:a.paths,maxActivities:p.plan.activities.filter(x=>x.mode==='AGENT'&&!s.history.some(y=>y.activityId===x.id)).length,expiresAt:s.expiresAt,methodology:p.context.methodology,...(s.repairEvidence?{repairEvidence:s.repairEvidence}:{}),restrictions:['Un único commit directo sobre el SHA base indicado. Solo archivos exactos revisados.','Preserva rama base, workflow, pruebas y datos. No despliegues ni debilites verificaciones. No ejecutes otra actividad. Respeta todas las confirmaciones del host y GitHub.','Si el alcance es insuficiente o surge un impedimento, detente e informa; no amplíes permisos.']};
  const {ticket}=await bridge({action:'start',context});if(!current(s)){await revoke(id);fail('Solicitud cancelada')}
  if(!/^[a-f0-9]{64}$/.test(ticket||''))fail('MCP no confirmó solicitud');
  const waiting=move(s,'WAITING_COMMIT',{message:'Esperando actividad autorizada en ChatGPT.'});await publishView(waiting,p);try{const details=workspaceDetails(projects.get(id),p.plan,waiting);if(validWorkspaceDetails(details))await bridge({action:'workspace-details',details})}catch{/* optional view; never changes authorization */}if(!current(waiting))fail('Solicitud cancelada');tickets.set(id,ticket);schedule(id);return {runner:waiting,ticket}
 }
 async function prepare(s,n,{reconcile=false}={}){
  const stored=read(s.projectId);if(closed||stored?.phase!==s.phase||stored.executionId!==s.executionId)fail('Estado cambió antes de preparar');
  const p=checked(s);if(n.phase!=='NEXT_READY'||!n.task)fail('No hay actividad ejecutable');
  const a=n.task,base=s.repairBase||s.lastCommit||s.base;
  const prepared=move(s,'PREPARING',{executionId:randomUUID(),activityId:a.id,wbs:a.wbs,title:a.title,paths:a.paths,activityBase:base,commit:null,runId:null,conclusion:null,expiresAt:now()+ttl,next:null,message:null,reconcileOnly:reconcile});
  live.set(s.projectId,prepared.executionId);
  try{await checkRefs(prepared,reconcile?null:base);if(!current(prepared))fail('Operación detenida');checked(prepared);if(reconcile){const x=move(prepared,'WAITING_COMMIT',{message:'Reconciliando commit existente; no se emite otro turno.'});schedule(s.projectId);return {runner:x}}return await arm(prepared,a,p)}
  catch(e){await finish(prepared,'BLOCKED',{message:String(e.message).slice(0,250)});throw e}
 }
 async function advance(s){
  const p=checked(s),n=choose(s,p);const next=move(s,n.phase,{next:nextInfo(n),message:n.message|| (n.phase==='PROJECT_COMPLETED'?'Todas las actividades registradas; revisa la evidencia funcional.':'Siguiente actividad lista.')});
  if(n.phase!=='NEXT_READY'){await publishView(next,p);await revoke(s.projectId);return {runner:next}}
  const session=await bridge({action:'session-status',projectId:s.projectId});
  if(closed||read(s.projectId)?.phase!=='NEXT_READY')return {runner:read(s.projectId)};
  if(session.phase!=='ACTIVE'||s.reconcileOnly){await revoke(s.projectId);return {runner:move(next,'NEXT_READY',{message:'CI aprobado. Reanuda y autoriza una nueva sesión para continuar.'})}}
  return await prepare(next,n);
 }
 async function tick(id){
  let s=read(id);if(!s||!current(s))return;
  try{
   const p=checked(s),a=p.plan.activities.find(x=>x.id===s.activityId);if(!a||JSON.stringify(a.paths)!==JSON.stringify(s.paths))fail('Alcance cambió');
   const session=await bridge({action:'session-status',projectId:id});if(!current(s))return;
   if(session.contextObservation&&JSON.stringify(session.contextObservation)!==JSON.stringify(s.contextObservation)){s=save({...s,contextObservation:session.contextObservation})}
   const head=await checkRefs(s);if(!current(s))return;
   if(head===s.activityBase){
    if(s.commit)fail('La rama retrocedió');
    if(s.reconcileOnly||['STOPPED','EXPIRED'].includes(session.phase)||now()>=s.expiresAt){await finish(s,'STOPPED',{message:'Sin commit nuevo. Sesión detenida: '+(session.reason||session.phase)+'. Reanuda explícitamente.'});return}
    schedule(id);return;
   }
   if(s.commit&&head!==s.commit)fail('La rama cambió durante CI');
   const c=await api(s.repository,'commits/'+head);if(!current(s))return;
   if(c.sha!==head||c.parents?.length!==1||c.parents[0].sha!==s.activityBase||!genericChanges(s.paths,c.files))fail('Commit fuera del alcance revisado o padre incorrecto');
   tickets.delete(id);const waiting=s.commit?s:move(s,'WAITING_CI',{commit:head,message:'Commit localizado; verificando CI.'});
   await publishView(waiting,p);if(!current(s))return;
   const runs=(await api(s.repository,'actions/workflows/'+s.workflowId+'/runs?event=push&head_sha='+head+'&branch='+encodeURIComponent(s.branch)+'&per_page=100')).workflow_runs;
   if(!current(s))return;
   const matching=(runs||[]).filter(r=>r.head_sha===head&&r.head_branch===s.branch&&r.workflow_id===s.workflowId&&r.event==='push');
   if(matching.length>1||matching.some(r=>r.run_attempt!==1)||waiting.runId&&matching.length&&String(matching[0].id)!==waiting.runId)fail('CI ambiguo o reejecutado; requiere revisión');
   const r=matching[0];
   if(!r||r.status!=='completed'){if(now()>=s.expiresAt){await finish(waiting,'EXPIRED',{message:'Commit conservado; CI no terminó a tiempo. Reanuda para reconciliar, sin nuevo commit.'});return}schedule(id);return}
   const runId=String(r.id);if(!/^\d+$/.test(runId))fail('ID de CI inválido');
   const observed=move(waiting,'WAITING_CI',{runId});await publishView(observed,p);if(!current(s))return;
   if(r.conclusion!=='success'){await finish(observed,'CI_FAILED',{conclusion:r.conclusion,message:'CI falló. Requiere diagnóstico; no se reintenta ni debilitan pruebas automáticamente.'});return}
   const j=await api(s.repository,'actions/runs/'+runId+'/jobs?filter=latest&per_page=100');if(!current(s))return;
   if(!Array.isArray(j.jobs)||j.total_count>j.jobs.length||!j.jobs.some(x=>x.head_sha===head&&x.conclusion==='success')||j.jobs.some(x=>x.head_sha!==head||!['success','skipped'].includes(x.conclusion)))fail('Evidencia CI incompleta');
   await checkRefs(s,head);if(!current(s))return;checked(s);
   const evidence={activityId:s.activityId,wbs:s.wbs,title:s.title,base:s.activityBase,commit:head,runId,conclusion:'success',scopeVerified:true,...(s.repairEvidence?{repairOf:s.repairEvidence}: {})};
   detach(id);const done=move(observed,'COMPLETED',{lastCommit:head,repairBase:null,repairEvidence:null,commit:head,conclusion:'success',history:[...s.history,evidence],message:'Alcance y CI verificados; no equivale a aceptación funcional.'});
   await publishView(done,p);await revoke(id,false);if(read(id)?.phase!=='COMPLETED'||closed)return;await advance(done);
  }catch(e){if(current(s))await finish(read(id),'BLOCKED',{message:String(e.message).slice(0,250)});else if(read(id)?.phase==='COMPLETED'){move(read(id),'BLOCKED',{message:String(e.message).slice(0,250)});await revoke(id)}}
 }
 async function start(project,config){
  const id=project.id;if(closed||locks.size||live.size)fail('Hay otra operación de ejecución activa');
  const old=get(id);if(old&&old.phase!=='NEXT_READY'&&old.phase!=='COMPLETED')fail('Usa reanudación o resolución del estado actual');
  locks.add(id);
  try{
   const p=check(project,config,old),g=config.github;
   if(old){const session=await bridge({action:'session-status',projectId:id});if(session.busy)fail('Existe otra sesión MCP activa');if(!await revoke(id))fail('No se confirmó revocación MCP');await bridge({action:'session-reset',projectId:id});const n=choose(old,p);if(n.phase!=='NEXT_READY')return {runner:move(old,n.phase,{next:nextInfo(n),message:n.message})};return await prepare(old,n)}
   const status=await bridge({action:'session-status',projectId:id});if(status.busy||status.phase==='ACTIVE')fail('Existe otra sesión MCP activa');
   const branch='experiment/project-'+id;
   if(g.branch===branch)fail('La rama de trabajo coincide con la base');
   const [base,workflow]=await Promise.all([api(g.repository,'branches/'+encodeURIComponent(g.branch)),api(g.repository,'actions/workflows/'+g.workflow.id)]);
   if(base.commit?.sha!==g.baseSha||workflow.path!==g.workflow.path||workflow.state!=='active')fail('Rama base o CI cambió');
   let s=save({schema:2,projectId:id,executionId:randomUUID(),repository:g.repository,baseBranch:g.branch,base:g.baseSha,branch,workflowId:g.workflow.id,workflowPath:g.workflow.path,proposalHash:p.plan.proposalHash,phase:'PREPARING',history:[],resolutions:[],audit:[{phase:'PREPARING',at:new Date(now()).toISOString()}]});
   live.set(id,s.executionId);
   try{
    const r=await gh(['api','repos/'+g.repository+'/git/refs','--method','POST','-f','ref=refs/heads/'+branch,'-f','sha='+g.baseSha]);
    if(!current(s))fail('Operación detenida');if(r.ref!=='refs/heads/'+branch||r.object?.sha!==g.baseSha)fail('Rama no confirmada');
    detach(id);s=move(s,'NEXT_READY',{lastCommit:g.baseSha});const n=choose(s,p);
    if(n.phase!=='NEXT_READY')return {runner:move(s,n.phase,{next:nextInfo(n),message:n.message})};
    return await prepare(s,n);
   }catch(e){if(current(s))await finish(s,'BLOCKED',{message:'No se confirmó creación de rama. Inspecciona GitHub; no se reintentará automáticamente.'});throw e}
  }finally{locks.delete(id)}
 }
 async function resume(project,config){
  const id=project.id;if(closed||locks.size||live.size)fail('Hay otra operación de ejecución activa');
  const s=get(id);if(!s||!['STOPPED','EXPIRED','INTERRUPTED'].includes(s.phase))fail('Estado no reanudable sin revisión');
  locks.add(id);
  try{
   const p=check(project,config,s),n=choose(s,p);if(n.phase!=='NEXT_READY'||s.activityId&&!s.history.some(x=>x.activityId===s.activityId)&&s.activityId!==n.task.id)fail('Actividad ya no coincide con el plan');
   const session=await bridge({action:'session-status',projectId:id});if(session.busy)fail('Existe otra sesión MCP activa');if(!await revoke(id))fail('No se confirmó revocación MCP');await bridge({action:'session-reset',projectId:id});
   const head=await checkRefs(s),expected=s.repairBase||s.lastCommit||s.base;
   if(read(id)?.phase!==s.phase||closed)fail('Estado cambió');
   return await prepare(s,n,{reconcile:head!==expected});
  }finally{locks.delete(id)}
 }
 async function repair(project,config){
  const id=project.id;if(closed||locks.size||live.size)fail('Hay otra operación activa');
  const s=get(id);if(s?.phase!=='CI_FAILED'||!isSha(s.commit)||!/^\d+$/.test(s.runId||'')||(s.repairAttempts||[]).filter(x=>x.activityId===s.activityId).length>=2)fail('No hay fallo de CI reparable o se alcanzó el máximo de intentos de esta actividad');
  locks.add(id);
  try{
   const p=check(project,config,s),n=choose(s,p);if(n.phase!=='NEXT_READY'||n.task.id!==s.activityId)fail('Actividad fuera del plan');
   const session=await bridge({action:'session-status',projectId:id});if(session.busy)fail('Existe otra sesión MCP activa');
   const [head,run]=await Promise.all([checkRefs(s,s.commit),api(s.repository,'actions/runs/'+s.runId)]);
   if(head!==s.commit||run.head_sha!==head||run.head_branch!==s.branch||run.workflow_id!==s.workflowId||run.event!=='push'||run.run_attempt!==1||run.status!=='completed'||run.conclusion!=='failure')fail('CI no corresponde a un fallo confirmado y reparable');
   if(read(id)?.phase!=='CI_FAILED'||closed)fail('Estado cambió');
   if(!await revoke(id))fail('No se confirmó revocación MCP');await bridge({action:'session-reset',projectId:id});
   if(read(id)?.phase!=='CI_FAILED'||closed)fail('Estado cambió');
   const evidence={activityId:s.activityId,commit:head,runId:s.runId,conclusion:run.conclusion,at:new Date(now()).toISOString()};
   const next=move(s,'NEXT_READY',{repairBase:head,repairEvidence:evidence,repairAttempts:[...(s.repairAttempts||[]),evidence],message:'Reparación explícita de CI; mismo alcance autorizado.'});
   return await prepare(next,n);
  }finally{locks.delete(id)}
 }
 async function stopConfirmed(id){
  const s=read(id);detach(id);const result=s&&(active.has(s.phase)||s.phase==='NEXT_READY'||s.phase==='COMPLETED')?move(s,'STOPPED',{message:'Detenido por el usuario. No cancela un turno o commit ya iniciado.'}):s;
  if(result)await publishView(result);if(!await revoke(id))fail('Seguimiento detenido; revocación MCP no confirmada. Detén también el componente.');
  return result;
 }
 async function resolveHuman(project,config,d){
  const id=project.id;if(closed||locks.size||live.size)fail('Hay una operación activa');
  const s=get(id);if(s?.phase!=='HUMAN_REQUIRED')fail('No hay intervención pendiente');
  const p=check(project,config,s),n=choose(s,p),a=n.task;
  if(!a||d?.proposalHash!==s.proposalHash||d.activityId!==a.id||typeof d.evidence!=='string'||!d.evidence.trim()||d.evidence.length>2000||Object.keys(d).length!==3)fail('Evidencia o actividad inválida');
  locks.add(id);
  try{
   await checkRefs(s,s.lastCommit||s.base);if(read(id)?.phase!=='HUMAN_REQUIRED')fail('Estado cambió');
   const source=p.plan.activities.find(x=>x.id===a.id);
   const patch=a.mode==='AGENT'?{resolutions:[...s.resolutions,...source.blockers.map((text,index)=>({activityId:a.id,index,text,evidence:d.evidence,at:new Date(now()).toISOString()}))]}:{history:[...s.history,{activityId:a.id,wbs:a.wbs,title:a.title,conclusion:'human_accepted',evidence:d.evidence,at:new Date(now()).toISOString()}]};
   const resolved=move(s,'COMPLETED',patch),next=choose(resolved,p);
   return move(resolved,next.phase,{next:nextInfo(next),message:next.message||'Intervención registrada. Presiona Play para continuar.'});
  }finally{locks.delete(id)}
 }
 function getTicket(id){const s=read(id);return s?.phase==='WAITING_COMMIT'&&now()<s.expiresAt?tickets.get(id):undefined}
 async function getSession(id){try{return await bridge({action:'session-status',projectId:id})}catch{return {phase:'UNAVAILABLE'}}}
 function close(){closed=true;for(const id of live.keys()){const s=read(id);detach(id);if(s&&active.has(s.phase))move(s,'INTERRUPTED',{message:'Backend detenido. Reanuda para reconciliar.'});void revoke(id)}}
 return {get,start,resume,repair,stopConfirmed,resolveHuman,getTicket,getSession,close};
}
