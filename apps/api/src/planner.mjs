import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {safePath,validPaths,projectEligible} from '../../../packages/contracts/src/project-policy.mjs';
const exec=promisify(execFile);
const ghRead=async args=>JSON.parse((await exec('gh',args,{timeout:20000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'}})).stdout);
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const fail=m=>{throw Error(m)};
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const str=(v,max=2000)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const repo=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(v)&&!v.endsWith('/.')&&!v.endsWith('/..');
export const methodology=Object.freeze({
 repository:'CarloAguirre/pstack',commit:'d478a0dd244b72c5bbac8c98b132c373a3502375',
 principles:[
 {id:'sequence-verifiable-units',path:'skills/principle-sequence-verifiable-units/SKILL.md',rule:'Ordenar unidades pequeñas que terminen en evidencia comprobable; verificar antes de avanzar.'},
 {id:'prove-it-works',path:'skills/principle-prove-it-works/SKILL.md',rule:'Verificar el artefacto y el flujo real; compilación y CI no sustituyen aceptación funcional.'},
 {id:'boundary-discipline',path:'skills/principle-boundary-discipline/SKILL.md',rule:'Validar en límites del sistema y separar lógica de negocio de transporte.'},
 {id:'test-behavior-not-implementation',path:'skills/principle-test-behavior-not-implementation/SKILL.md',rule:'Pruebas sobre comportamiento observable y resultados esperados concretos.'},
 {id:'fix-root-causes',path:'skills/principle-fix-root-causes/SKILL.md',rule:'Reproducir, investigar causa raíz y corregirla; no silenciar síntomas.'}
 ],
 adaptation:'Selección auditada de principios; no runtime ni playbook autónomo. Sin subagentes, loops, ejecución o cambios de permisos.'
});
export async function buildContext(project,config,{gh=ghRead,generic=false}={}){
 const g=config.github,p=config.pstack;
 if(!g||!p||(!generic&&!config.chat?.url))fail(generic?'Configura GitHub y Pstack primero':'Configura GitHub, ChatGPT Web y Pstack primero');
 if(!repo(g.repository)||!sha(g.baseSha)||!str(g.branch,250)||!Number.isSafeInteger(g.workflow?.id))fail('Configuración GitHub inválida');
 if(p.repository!==methodology.repository||!str(p.ref,250))fail('Usa el fork Pstack auditado');
 if(generic&&!projectEligible(project,g))fail('Proyecto, referencia o workflow inválido');
 if(project.activities.length>100)fail('Piloto limitado a 100 actividades; divide el proyecto');
 const [target,source]=await Promise.all([gh(['api','repos/'+g.repository+'/commits/'+encodeURIComponent(g.branch)]),gh(['api','repos/'+p.repository+'/commits/'+encodeURIComponent(p.ref)])]);
 if(target.sha!==g.baseSha)fail('La rama base cambió. Reconfigura GitHub antes de planificar.');
 if(source.sha!==methodology.commit)fail('Referencia Pstack distinta del commit auditado. Fija la referencia al commit '+methodology.commit);
 if(!sha(target.commit?.tree?.sha))fail('Árbol GitHub inválido');
 const tree=await gh(['api','repos/'+g.repository+'/git/trees/'+target.commit.tree.sha+'?recursive=1']);
 if(tree.truncated||!Array.isArray(tree.tree))fail('Inventario incompleto');
 const paths=generic?tree.tree.filter(x=>x.type==='blob'&&safePath(x.path)).map(x=>x.path).slice(0,500):tree.tree.filter(x=>x.type==='blob'&&typeof x.path==='string'&&/^(?:apps\/|packages\/|README\.md$|AGENTS\.md$|package\.json$|\.github\/workflows\/)/.test(x.path)&&!/(?:^|\/)(?:\.env[^/]*|node_modules|dist|secrets?|credentials?)(?:\/|$)/i.test(x.path)&&!/(?:\.pem|\.key|\.pfx)$/i.test(x.path)).map(x=>x.path).slice(0,250);
 const context={schema:generic?2:1,projectId:project.id,projectName:project.name,edtSha:project.source.sha256,repository:{name:g.repository,branch:g.branch,sha:g.baseSha,workflow:g.workflow,paths},methodology,activities:project.activities.map(a=>({id:a.id,wbs:a.wbs,row:a.row,title:a.title,role:a.role,scope:a.scope,stage:a.stage,description:a.description})),assumptions:project.assumptions,stages:project.stages};
 if(Buffer.byteLength(JSON.stringify(context))>100000)fail('Contexto excede límite del piloto');
 return {...context,contextHash:hash(context)};
}
export function validatePlan(context,proposal){
 if(!exact(proposal,['contextHash','activities'])||proposal.contextHash!==context.contextHash||!Array.isArray(proposal.activities)||proposal.activities.length!==context.activities.length)fail('Propuesta no coincide con el contexto o cobertura');
 const source=new Map(context.activities.map(a=>[a.id,a])),nodes=new Map(),allowed=new Set(methodology.principles.map(p=>p.id));
 for(const a of proposal.activities){
 if(!exact(a,context.schema===2?['id','mode','objective','dependencies','acceptance','validation','blockers','principles','paths']:['id','mode','objective','dependencies','acceptance','validation','blockers','principles'])||!source.has(a.id)||nodes.has(a.id))fail('Actividad desconocida, duplicada o con campos inválidos');
 if(!['AGENT','MIXED','HUMAN','EXTERNAL'].includes(a.mode)||(source.get(a.id).scope==='EXTERNAL')!==(a.mode==='EXTERNAL'))fail('Clasificación incompatible con el equipo');
 if(!str(a.objective)||!str(a.validation)||!Array.isArray(a.dependencies)||a.dependencies.length>100||new Set(a.dependencies).size!==a.dependencies.length||a.dependencies.some(d=>d===a.id||!source.has(d)))fail('Objetivo, validación o dependencias inválidas');
 if(!Array.isArray(a.acceptance)||!a.acceptance.length||a.acceptance.length>12||a.acceptance.some(x=>!str(x))||!Array.isArray(a.blockers)||a.blockers.length>12||a.blockers.some(x=>!str(x)))fail('Criterios o impedimentos inválidos');
 if(!Array.isArray(a.principles)||!a.principles.length||a.principles.some(x=>!allowed.has(x))||new Set(a.principles).size!==a.principles.length)fail('Principios no auditados');
 if(context.schema===2&&(a.mode==='AGENT'?!validPaths(a.paths):!Array.isArray(a.paths)||a.paths.length!==0))fail('Alcance de archivos inválido; solo AGENT puede declarar rutas exactas');
 nodes.set(a.id,a);
 }
 const done=new Set(),order=[];
 while(done.size<nodes.size){
 const ready=[...nodes.values()].filter(a=>!done.has(a.id)&&a.dependencies.every(d=>done.has(d)));
 if(!ready.length)fail('Dependencias cíclicas');
 for(const a of ready){done.add(a.id);order.push(a.id)}
 }
 return {activities:order.map(id=>nodes.get(id)),order,proposalHash:hash(proposal)};
}
export function ensureCurrent(s,project,config){if(!s||s.context.edtSha!==project.source.sha256||s.context.repository.name!==config.github?.repository||s.context.repository.sha!==config.github?.baseSha||s.context.repository.branch!==config.github?.branch||s.context.repository.workflow.id!==config.github?.workflow?.id||config.pstack?.repository!==methodology.repository||s.pstackRef!==config.pstack?.ref||(s.context.schema!==2&&(!config.chat?.url||s.chatUrl!==config.chat.url)))fail('Contexto obsoleto; genera otro')}
export async function preparePlannerState(project,config,options){const context=await buildContext(project,config,options);return {phase:'CONTEXT_READY',context,pstackRef:config.pstack.ref,...(context.schema===2?{}:{chatUrl:config.chat.url}),createdAt:new Date().toISOString()}}
export function proposePlannerState(s,project,config,proposal){ensureCurrent(s,project,config);if(!['CONTEXT_READY','AWAITING_REVIEW'].includes(s.phase))fail('Genera un contexto nuevo');return {...s,phase:'AWAITING_REVIEW',plan:validatePlan(s.context,proposal)}}
export function approvePlannerState(s,project,config,data){ensureCurrent(s,project,config);if(s.phase!=='AWAITING_REVIEW'||!exact(data,['proposalHash'])||data.proposalHash!==s.plan.proposalHash)fail('Propuesta no revisada o digest distinto');return {...s,phase:'PLAN_REVIEWED',reviewedAt:new Date().toISOString()}}

export function createPlanner(root,options={}){
 const dir=join(root,'planner-v66');
 const path=id=>{if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))fail('ID inválido');return join(dir,id+'.json')};
 function get(id){try{return JSON.parse(readFileSync(path(id),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}}
 function save(id,value){mkdirSync(dir,{recursive:true,mode:0o700});const dest=path(id),tmp=dest+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(value,null,2),{mode:0o600,flag:'wx'});renameSync(tmp,dest);return value}
 async function prepare(project,config){return save(project.id,await preparePlannerState(project,config,options))}
 function propose(project,config,proposal){return save(project.id,proposePlannerState(get(project.id),project,config,proposal))}
 function approve(project,config,data){return save(project.id,approvePlannerState(get(project.id),project,config,data))}
 return {get,prepare,propose,approve};
}
