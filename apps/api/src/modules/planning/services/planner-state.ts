import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import type {ProjectDetail,Integrations,PlanProposal,ScopedPlanProposal,PlanReview,PlanningContext,PlannerState} from '@agent/contracts';
import {safePath,projectEligible,prototypeReferencePath,isPrototypePath} from '@agent/contracts';
import {repoOk,shaOk} from '../../integrations/domain/integration-policy.js';
import {methodology,validatePlan,hash,fail,exact,str} from '../domain/plan-validation.js';
type Dict=Record<string,unknown>;
const record=(v:unknown):Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Dict:{};
const exec=promisify(execFile);
const ghRead=async(args:string[]):Promise<unknown>=>JSON.parse((await exec('gh',args,{timeout:20000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'}})).stdout);
export type PlannerOptions={gh?:(args:string[])=>unknown|Promise<unknown>;generic?:boolean};
export interface PlannerStore {
 get(id:string):PlannerState|null;
 prepare(project:ProjectDetail,config:Integrations):Promise<PlannerState>;
 propose(project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal):PlannerState;
 approve(project:ProjectDetail,config:Integrations,data:PlanReview):PlannerState;
}
export interface AsyncPlannerStore {
 get(id:string):Promise<PlannerState|null>;
 prepare(project:ProjectDetail,config:Integrations):Promise<PlannerState>;
 propose(project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal):Promise<PlannerState>;
 approve(project:ProjectDetail,config:Integrations,data:PlanReview):Promise<PlannerState>;
}

export async function buildContext(project:ProjectDetail,config:Integrations,{gh=ghRead,generic=false}:PlannerOptions={}):Promise<PlanningContext>{
 const g=config.github,p=config.pstack;
 if(!g||!p||(!generic&&!config.chat?.url))fail(generic?'Configura GitHub y Pstack primero':'Configura GitHub, ChatGPT Web y Pstack primero');
 if(!repoOk(g.repository)||!shaOk(g.baseSha)||!str(g.branch,250)||!Number.isSafeInteger(g.workflow?.id))fail('Configuración GitHub inválida');
 if(p.repository!==methodology.repository||!str(p.ref,250))fail('Usa el fork Pstack auditado');
 if(generic&&!projectEligible(project,g))fail('Proyecto, referencia o workflow inválido');
 if(project.activities.length>100)fail('Piloto limitado a 100 actividades; divide el proyecto');
 const [rawTarget,rawSource]=await Promise.all([gh(['api','repos/'+g.repository+'/commits/'+encodeURIComponent(g.branch)]),gh(['api','repos/'+p.repository+'/commits/'+encodeURIComponent(p.ref)])]);
 const target=record(rawTarget),source=record(rawSource);
 if(target.sha!==g.baseSha)fail('La rama base cambió. Reconfigura GitHub antes de planificar.');
 if(source.sha!==methodology.commit)fail('Referencia Pstack distinta del commit auditado. Fija la referencia al commit '+methodology.commit);
 const treeSha=record(record(target.commit).tree).sha;
 if(!shaOk(treeSha))fail('Árbol GitHub inválido');
 const tree=record(await gh(['api','repos/'+g.repository+'/git/trees/'+treeSha+'?recursive=1']));
 if(tree.truncated||!Array.isArray(tree.tree))fail('Inventario incompleto');
 const items=(tree.tree as unknown[]).map(record);
 const paths=generic?[...items.filter(x=>x.type==='blob'&&(x.mode==='100644'||x.mode==='100755')&&prototypeReferencePath(x.path)).map(x=>x.path as string),...items.filter(x=>x.type==='blob'&&!isPrototypePath(x.path)&&safePath(x.path)).map(x=>x.path as string)].slice(0,500):items.filter(x=>x.type==='blob'&&typeof x.path==='string'&&/^(?:apps\/|packages\/|README\.md$|AGENTS\.md$|package\.json$|\.github\/workflows\/)/.test(x.path)&&!/(?:^|\/)(?:\.env[^/]*|node_modules|dist|secrets?|credentials?)(?:\/|$)/i.test(x.path)&&!/(?:\.pem|\.key|\.pfx)$/i.test(x.path)).map(x=>x.path as string).slice(0,250);
 const context:Omit<PlanningContext,'contextHash'>={schema:generic?2:1,projectId:project.id,projectName:project.name,edtSha:project.source.sha256,repository:{name:g.repository,branch:g.branch,sha:g.baseSha,workflow:g.workflow,paths},methodology,activities:project.activities.map(a=>({id:a.id,wbs:a.wbs,row:a.row,title:a.title,role:a.role,scope:a.scope,stage:a.stage,description:a.description})),assumptions:project.assumptions,stages:project.stages};
 if(Buffer.byteLength(JSON.stringify(context))>100000)fail('Contexto excede límite del piloto');
 return {...context,contextHash:hash(context)};
}

export function ensureCurrent(s:PlannerState|null,project:ProjectDetail,config:Integrations):asserts s is PlannerState{
 if(!s||s.context.edtSha!==project.source.sha256||s.context.repository.name!==config.github?.repository||s.context.repository.sha!==config.github?.baseSha||s.context.repository.branch!==config.github?.branch||s.context.repository.workflow.id!==config.github?.workflow?.id||config.pstack?.repository!==methodology.repository||s.pstackRef!==config.pstack?.ref||(s.context.schema!==2&&(!config.chat?.url||s.chatUrl!==config.chat.url)))fail('Contexto obsoleto; genera otro');
}
export async function preparePlannerState(project:ProjectDetail,config:Integrations,options?:PlannerOptions):Promise<PlannerState>{
 const context=await buildContext(project,config,options);
 if(!config.pstack||(context.schema!==2&&!config.chat))fail('Contexto obsoleto; genera otro');
 return {phase:'CONTEXT_READY',context,pstackRef:config.pstack.ref,...(context.schema===2?{}:{chatUrl:config.chat!.url}),createdAt:new Date().toISOString()};
}
export function proposePlannerState(s:PlannerState|null,project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal):PlannerState{
 ensureCurrent(s,project,config);if(!['CONTEXT_READY','AWAITING_REVIEW'].includes(s.phase))fail('Genera un contexto nuevo');
 return {...s,phase:'AWAITING_REVIEW',plan:validatePlan(s.context,proposal)};
}
export function approvePlannerState(s:PlannerState|null,project:ProjectDetail,config:Integrations,data:PlanReview):PlannerState{
 ensureCurrent(s,project,config);if(s.phase!=='AWAITING_REVIEW'||!s.plan||!exact(data,['proposalHash'])||data.proposalHash!==s.plan.proposalHash)fail('Propuesta no revisada o digest distinto');
 return {...s,phase:'PLAN_REVIEWED',reviewedAt:new Date().toISOString()};
}
