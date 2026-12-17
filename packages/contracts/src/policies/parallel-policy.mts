import {existingVerification} from './verification-policy.mjs';
import {validPaths,selectGeneral} from './project-policy.mjs';
import type {ProjectDetail} from '../dtos/projects.mjs';
import type {ValidatedPlan} from '../dtos/planning.mjs';
import type {GeneralHistoryEntry,GeneralSelectedTask} from '../dtos/runner.mjs';
export type ParallelTask=GeneralSelectedTask&{paths:string[]};
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
// Windows-compatible conservative collision check, including file/directory
// prefix conflicts. Dependencies are business/semantic constraints from EDT.
export function parallelPathsConflict(a:readonly string[],b:readonly string[]){
 return a.some(x=>b.some(y=>{const p=x.toLowerCase(),q=y.toLowerCase();return p===q||p.startsWith(q+'/')||q.startsWith(p+'/')}));
}
export function parallelBarrier(paths:readonly string[]){
 return paths.some(p=>!p.includes('/')||/(?:^|\/)(?:contracts|migrations?|seeds?|scripts|config|configuration)(?:\/|$)|(?:^|\/)(?:package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|tsconfig[^/]*\.json|[^/]*\.config\.[^/]+|docker[^/]*|compose[^/]*|\.gitignore|\.editorconfig|[^/]+\.sql)$/i.test(p));
}
function eligible(a:unknown):a is ParallelTask{
 const t=object(a);
 return !existingVerification(t)&&typeof t.id==='string'&&t.id.length>0&&t.id.length<=200&&t.mode==='AGENT'&&typeof t.wbs==='string'&&typeof t.title==='string'&&typeof t.description==='string'&&Array.isArray(t.dependencies)&&t.dependencies.every(x=>typeof x==='string')&&Array.isArray(t.blockers)&&t.blockers.length===0&&validPaths(t.paths)&&!parallelBarrier(t.paths);
}
export function validParallelActivities(primary:unknown,siblings:unknown,capacity=5):siblings is ParallelTask[]{
 if(!Number.isInteger(capacity)||capacity<2||capacity>5||!eligible(primary)||!Array.isArray(siblings)||!siblings.length||siblings.length>=capacity||!siblings.every(eligible))return false;
 const all=[primary,...siblings],ids=new Set(all.map(a=>a.id));
 return ids.size===all.length&&all.every((a,i)=>!a.dependencies.some(d=>ids.has(d))&&all.slice(0,i).every(b=>!parallelPathsConflict(a.paths,b.paths)));
}
// A contiguous ready prefix is deliberately conservative: existing runner
// publication order stays authoritative, never jump an external acceptance,
// blocked activity, shared path, dependency, or infrastructure barrier.
export function selectParallelWave(project:ProjectDetail,plan:ValidatedPlan,history:GeneralHistoryEntry[],capacity:number):ParallelTask[]{
 const first=selectGeneral(project,plan,history);
 if(first.phase!=='NEXT_READY')return [];
 if(!Number.isInteger(capacity)||capacity<2||capacity>5||!eligible(first.task))return [first.task];
 const done=new Set(history.filter(h=>h.conclusion==='success'||h.conclusion==='human_accepted').map(h=>h.activityId));
 const pending=plan.activities.filter(a=>!done.has(a.id));
 if(pending[0]?.id!==first.task.id)return [first.task];
 const wave:ParallelTask[]=[first.task];
 for(const a of pending.slice(1)){
  if(wave.length>=capacity||a.mode!=='AGENT'||!a.dependencies.every(d=>done.has(d)))break;
  const source=project.activities.find(x=>x.id===a.id);
  if(!source||source.scope!=='DEVELOPMENT')break;
  const task={...a,wbs:source.wbs,title:source.title,description:source.description};
  if(!eligible(task)||!validParallelActivities(wave[0],[...wave.slice(1),task],capacity))break;
  wave.push(task);
 }
 return wave;
}
