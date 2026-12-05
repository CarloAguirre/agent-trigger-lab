// Immutable read-only details of the reviewed project. Sent once at activation, not on polls.
import {validPaths} from './project-policy.mjs';
export const MAX_WORKSPACE_DETAILS_BYTES=512000;
const str=(v,max=100000)=>typeof v==='string'&&v.length<=max;
const text=v=>typeof v==='string'?v:'';
const num=v=>Number.isFinite(v)?v:null;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const list=(v,max,count)=>Array.isArray(v)&&v.length<=count&&v.every(x=>str(x,max));
export function workspaceDetails(project,plan,state){
 const activities=plan.activities.map((p,i)=>{
  const a=project.activities.find(x=>x.id===p.id);
  if(!a)throw Error('Missing activity');
  return {id:p.id,wbs:text(a.wbs),title:text(a.title),role:text(a.role),team:text(a.team),hours:num(a.hours),roleHours:num(a.roleHours),row:num(a.row),source:text(a.source),description:text(a.description),sequence:i+1,plan:{mode:p.mode,objective:p.objective,dependencies:[...p.dependencies],acceptance:[...p.acceptance],validation:p.validation,blockers:[...p.blockers],principles:[...p.principles],paths:[...(p.paths||[])]}};
 });
 return {schema:1,projectId:state.projectId,proposalHash:state.proposalHash,repository:state.repository,activities};
}
export function validWorkspaceDetails(v){
 if(!exact(v,['schema','projectId','proposalHash','repository','activities'])||v.schema!==1||!/^[a-f0-9-]{36}$/.test(v.projectId||'')||!/^[a-f0-9]{64}$/.test(v.proposalHash||'')||typeof v.repository!=='string'||!Array.isArray(v.activities)||v.activities.length<1||v.activities.length>100||Buffer.byteLength(JSON.stringify(v))>MAX_WORKSPACE_DETAILS_BYTES)return false;
 const ids=new Set();
 for(let i=0;i<v.activities.length;i++){
  const a=v.activities[i],p=a?.plan;
  if(!exact(a,['id','wbs','title','role','team','hours','roleHours','row','source','description','sequence','plan'])||!str(a.id,200)||!a.id||ids.has(a.id)||!['wbs','title','role','team','source','description'].every(k=>str(a[k]))||!['hours','roleHours','row'].every(k=>a[k]===null||Number.isFinite(a[k]))||a.sequence!==i+1||!exact(p,['mode','objective','dependencies','acceptance','validation','blockers','principles','paths'])||!['AGENT','MIXED','HUMAN','EXTERNAL'].includes(p.mode)||!str(p.objective,2000)||!str(p.validation,2000)||!list(p.dependencies,200,100)||!list(p.acceptance,2000,12)||!list(p.blockers,2000,12)||!list(p.principles,200,20)||(p.mode==='AGENT'?!validPaths(p.paths):!Array.isArray(p.paths)||p.paths.length!==0))return false;
  ids.add(a.id);
 }
 return v.activities.every(a=>a.plan.dependencies.every(d=>ids.has(d)&&d!==a.id));
}
