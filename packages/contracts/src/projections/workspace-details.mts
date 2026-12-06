// Immutable read-only details of the reviewed project. Sent once at activation, not on polls.
import {validPaths} from '../policies/project-policy.mjs';
import type {ProjectDetail} from '../dtos/projects.mjs';
import type {ValidatedPlan} from '../dtos/planning.mjs';
import type {RunnerState} from '../dtos/runner.mjs';
import type {WorkspaceDetails} from '../dtos/workspace.mjs';
import {exact,boundedString as str,hex64,uuid,mode,finite,boundedList as list} from './workspace-guards.mjs';
export const MAX_WORKSPACE_DETAILS_BYTES=512000;
const text=(v:unknown)=>typeof v==='string'?v:'';
const num=(v:unknown)=>finite(v)?v:null;
export function workspaceDetails(project:ProjectDetail,plan:ValidatedPlan,state:RunnerState):WorkspaceDetails{
 const activities=plan.activities.map((p,i)=>{
  const a=project.activities.find(x=>x.id===p.id);if(!a)throw Error('Missing activity');
  return {id:p.id,wbs:text(a.wbs),title:text(a.title),role:text(a.role),team:text(a.team),hours:num(a.hours),roleHours:num(a.roleHours),row:num(a.row),source:text(a.source),description:text(a.description),sequence:i+1,plan:{mode:p.mode,objective:p.objective,dependencies:[...p.dependencies],acceptance:[...p.acceptance],validation:p.validation,blockers:[...p.blockers],principles:[...p.principles],paths:[...('paths' in p?p.paths||[]:[])]}};
 });
 return {schema:1,projectId:state.projectId,proposalHash:state.proposalHash,repository:state.repository,activities};
}
export function validWorkspaceDetails(v:unknown):v is WorkspaceDetails{
 if(!exact(v,['schema','projectId','proposalHash','repository','activities'])||v.schema!==1||!uuid(v.projectId)||!hex64(v.proposalHash)||typeof v.repository!=='string'||!Array.isArray(v.activities)||v.activities.length<1||v.activities.length>100)return false;
 try{if(Buffer.byteLength(JSON.stringify(v))>MAX_WORKSPACE_DETAILS_BYTES)return false}catch{return false}
 const ids=new Set<string>(),deps:{id:string;dependencies:string[]}[]=[];
 for(const [i,a] of (v.activities as unknown[]).entries()){
  if(!exact(a,['id','wbs','title','role','team','hours','roleHours','row','source','description','sequence','plan'])||!str(a.id,200)||!a.id||ids.has(a.id)||!['wbs','title','role','team','source','description'].every(k=>str(a[k]))||!['hours','roleHours','row'].every(k=>a[k]===null||finite(a[k]))||a.sequence!==i+1)return false;
  const p=a.plan;
  if(!exact(p,['mode','objective','dependencies','acceptance','validation','blockers','principles','paths'])||!mode(p.mode)||!str(p.objective,2000)||!str(p.validation,2000)||!list(p.dependencies,200,100)||!list(p.acceptance,2000,12)||!list(p.blockers,2000,12)||!list(p.principles,200,20)||(p.mode==='AGENT'?!validPaths(p.paths):!Array.isArray(p.paths)||p.paths.length!==0))return false;
  ids.add(a.id);deps.push({id:a.id,dependencies:p.dependencies});
 }
 return deps.every(a=>a.dependencies.every(d=>ids.has(d)&&d!==a.id));
}
