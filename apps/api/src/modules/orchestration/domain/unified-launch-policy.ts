import {randomUUID} from 'node:crypto';
import {validGeneralContext,safePath,isWorkflow} from '@agent/contracts';
import type {PlanningContext,UnifiedLaunchScope,UnifiedLaunchGrant,UnifiedLaunchDecision,ValidatedPlan} from '@agent/contracts';
import {exact,hash,methodology,validatePlan} from '@agent/contracts/planning';

export const UNIFIED_LAUNCH_TTL=50*60*1000;
const fail=(message:string):never=>{throw Error(message)};
const hex64=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);

// The policy takes a trusted, server-built context. A digest checks that the
// snapshot still matches; it is not authentication or a bearer credential.
function assertContext(context:PlanningContext):void{
 if(!validGeneralContext(context)||context.schema!==2||!isWorkflow(context.repository.workflow))fail('Contexto de lanzamiento inválido');
 const {contextHash,...snapshot}=context;
 if(!hex64(contextHash)||hash(snapshot)!==contextHash)fail('El contexto cambió');
 if(hash(context.methodology)!==hash(methodology))fail('Metodología no auditada');
}

export function validateUnifiedScope(input:unknown):UnifiedLaunchScope{
 if(!exact(input,['files','directories','maxAgentActivities']))return fail('Alcance de lanzamiento inválido');
 const {files,directories,maxAgentActivities}=input;
 function paths(value:unknown):string[]{
  if(!Array.isArray(value)||value.length>200||!value.every(safePath)||new Set(value).size!==value.length)return fail('Rutas autorizadas inválidas');
  return [...value];
 }
 const f=paths(files),d=paths(directories);
 if(f.length+d.length===0||f.length+d.length>200||typeof maxAgentActivities!=='number'||!Number.isSafeInteger(maxAgentActivities)||maxAgentActivities<1||maxAgentActivities>100)return fail('Límites de lanzamiento inválidos');
 return {files:f,directories:d,maxAgentActivities};
}
export function issueUnifiedGrant(context:PlanningContext,scope:unknown,now=Date.now()):UnifiedLaunchGrant{
 assertContext(context);
 if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(now+UNIFIED_LAUNCH_TTL))return fail('Reloj inválido');
 return {schema:1,id:randomUUID(),projectId:context.projectId,contextHash:context.contextHash,edtSha:context.edtSha,repository:context.repository.name,baseBranch:context.repository.branch,baseSha:context.repository.sha,developmentBranch:'experiment/project-'+context.projectId,workflowId:context.repository.workflow.id,workflowPath:context.repository.workflow.path,methodologyCommit:context.methodology.commit,scope:validateUnifiedScope(scope),issuedAt:now,expiresAt:now+UNIFIED_LAUNCH_TTL};
}
export function withinUnifiedScope(scope:UnifiedLaunchScope,path:unknown):boolean{
 return safePath(path)&&(scope.files.includes(path)||scope.directories.some(d=>path.startsWith(d+'/')));
}

// Called only with a server-owned grant; not an endpoint, ticket validator,
// revocation store, or replacement for runner verification.
export function evaluateUnifiedProposal(grant:UnifiedLaunchGrant,context:PlanningContext,proposal:unknown,now=Date.now()):{plan:ValidatedPlan;decision:UnifiedLaunchDecision}{
 assertContext(context);
 if(grant.schema!==1||!Number.isSafeInteger(now)||!Number.isSafeInteger(grant.issuedAt)||!Number.isSafeInteger(grant.expiresAt)||grant.expiresAt-grant.issuedAt!==UNIFIED_LAUNCH_TTL||now<grant.issuedAt||now>=grant.expiresAt)return fail('Autorización vencida o inválida');
 if(grant.projectId!==context.projectId||grant.contextHash!==context.contextHash||grant.edtSha!==context.edtSha||grant.repository!==context.repository.name||grant.baseBranch!==context.repository.branch||grant.baseSha!==context.repository.sha||grant.developmentBranch!=='experiment/project-'+context.projectId||grant.workflowId!==context.repository.workflow.id||grant.workflowPath!==context.repository.workflow.path||grant.methodologyCommit!==context.methodology.commit)return fail('La autorización no corresponde al contexto');
 const scope=validateUnifiedScope(grant.scope);
 const plan=validatePlan(context,proposal);
 const agents=plan.activities.filter(a=>a.mode==='AGENT');
 if(agents.length>scope.maxAgentActivities)return fail('La propuesta supera el número de actividades autorizadas');
 for(const activity of agents){
  if(!('paths' in activity)||!activity.paths.every(p=>withinUnifiedScope(scope,p)))return fail('La propuesta contiene archivos fuera del alcance autorizado');
 }
 return {plan,decision:{proposalHash:plan.proposalHash,agentActivityIds:agents.map(a=>a.id),humanActivityIds:plan.activities.filter(a=>a.mode!=='AGENT'||a.blockers.length>0).map(a=>a.id)}};
}
