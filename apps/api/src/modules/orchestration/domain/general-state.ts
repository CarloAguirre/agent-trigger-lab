import type {RunnerState,GeneralRunnerState,GeneralSelection,GeneralNextActivity,GeneralSelectedTask,PlannerState,ValidatedPlan,ProjectDetail,Integrations,GithubConfig,ResolveHumanRequest,RunnerPhase} from '@agent/contracts';
import {projectEligible,selectGeneral} from '@agent/contracts';
import {validatePlan} from '../../planning/domain/plan-validation.js';

export type ReviewedPlannerState=PlannerState&{plan:ValidatedPlan};
function fail(message:string):never{throw Error(message)}
export function verifyReviewedPlan(project:ProjectDetail,config:Integrations,p:PlannerState|null,s:RunnerState|null):ReviewedPlannerState{
 const g=config.github,c=p?.context;
 if(!p||!g||!projectEligible(project,g)||!g.permissions?.push||c?.schema!==2||p.phase!=='PLAN_REVIEWED'||!p.plan||c.projectId!==project.id||c.edtSha!==project.source.sha256||c.repository.name!==g.repository||c.repository.branch!==g.branch||c.repository.sha!==g.baseSha||c.repository.workflow.id!==g.workflow.id||c.repository.workflow.path!==g.workflow.path||p.pstackRef!==config.pstack?.ref||c.methodology.repository!==config.pstack?.repository)fail('Plan no revisado, permisos insuficientes o configuración modificada');
 validatePlan(c,{contextHash:c.contextHash,activities:p.plan.activities});
 if(s&&(s.schema!==2||s.repository!==g.repository||s.baseBranch!==g.branch||s.base!==g.baseSha||s.workflowId!==g.workflow.id||s.workflowPath!==g.workflow.path||s.branch!=='experiment/project-'+project.id||s.proposalHash!==p.plan.proposalHash))fail('Configuración o plan cambió; no se reanudará');
 return p as ReviewedPlannerState;
}
// A recovered execution may not silently drop a previously enabled local gate.
export function assertLocalCdPolicy(s:RunnerState|null,enabled:boolean){if(s?.localCdRequired===true&&!enabled)fail('Esta ejecución requiere CD local; inicia ACC con --local-cd.');}
export function initialGeneralState(project:ProjectDetail,g:GithubConfig,proposalHash:string,executionId:string,now:()=>number):GeneralRunnerState{
 const branch='experiment/project-'+project.id;
 return {schema:2,projectId:project.id,executionId,repository:g.repository,baseBranch:g.branch,base:g.baseSha,branch,workflowId:g.workflow.id,workflowPath:g.workflow.path,proposalHash,phase:'PREPARING',history:[],resolutions:[],audit:[{phase:'PREPARING',at:new Date(now()).toISOString()}]};
}
// This is the existing append-only state projection, not a new authorization gate.
export function transitionGeneral(s:GeneralRunnerState,phase:`${RunnerPhase}`,patch:Partial<GeneralRunnerState>,now:()=>number):GeneralRunnerState{
 return {...s,...patch,phase,audit:[...s.audit,{phase,at:new Date(now()).toISOString()}]};
}
export function remainingGeneralPlan(s:GeneralRunnerState,p:ReviewedPlannerState):ValidatedPlan{
 return {...p.plan,activities:p.plan.activities.map(a=>({...a,blockers:a.blockers.filter((_,i)=>!s.resolutions?.some(r=>r.activityId===a.id&&r.index===i&&r.text===a.blockers[i]))}))};
}
export function chooseGeneralActivity(project:ProjectDetail,s:GeneralRunnerState,p:ReviewedPlannerState):GeneralSelection{
 return selectGeneral(project,remainingGeneralPlan(s,p),s.history);
}
export function nextGeneralInfo(n:GeneralSelection):GeneralNextActivity|null{
 return n.task?{id:n.task.id,wbs:n.task.wbs,title:n.task.title,mode:n.task.mode,blockers:n.task.blockers}:null;
}
export function humanResolutionPatch(s:GeneralRunnerState,p:ReviewedPlannerState,a:GeneralSelectedTask,d:ResolveHumanRequest,now:()=>number):Partial<GeneralRunnerState>{
 const source=p.plan.activities.find(x=>x.id===a.id);
 if(!source)fail('Actividad no encontrada');
 return a.mode==='AGENT'?{resolutions:[...s.resolutions,...source.blockers.map((text,index)=>({activityId:a.id,index,text,evidence:d.evidence,at:new Date(now()).toISOString()}))]}:{history:[...s.history,{activityId:a.id,wbs:a.wbs,title:a.title,conclusion:'human_accepted',evidence:d.evidence,at:new Date(now()).toISOString()}]};
}
