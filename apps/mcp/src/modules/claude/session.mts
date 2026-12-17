import {randomUUID} from 'node:crypto';
import {validPaths,type ClaudeEfficiency,type ClaudeUsagePhase} from '@agent/contracts';
import {testPath} from './tdd-recovery.mjs';
export type ReviewModel='sonnet'|'haiku';
type WriterPhase='tdd'|'implementation'|'repair';
export interface SessionDispatch {id:string;resume:boolean;key:string;phase:WriterPhase;previousPhase?:WriterPhase}
type Binding={cwd:string;paths:readonly string[];efficiency:ClaudeEfficiency;phase:ClaudeUsagePhase;activityPaths?:readonly string[]};
const equal=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every((p,i)=>p===b[i]);
// One verified candidate/activity, including its test-first phase. A transition
// to implementation may use only the full scope already approved by ACC.
// Readers, other activities, other directories and unconfirmed sessions never
// supply writer identity. Each invocation receives its own current tool scope.
export function createWriterSession(){
 let previous:SessionDispatch|undefined;
 function begin(b:Binding):SessionDispatch|undefined{
  if(b.phase!=='tdd'&&b.phase!=='implementation'&&b.phase!=='repair'){previous=undefined;return;}
  const full=b.activityPaths??b.paths;
  if(b.activityPaths&&(!validPaths([...full])||!equal(b.paths,b.phase==='tdd'?full.filter(testPath):full)))throw Error('Writer phase differs from approved activity scope');
  if(b.phase==='tdd'&&!b.activityPaths){previous=undefined;return;}
  const key=JSON.stringify([b.cwd,full,b.efficiency,!!b.activityPaths]);
  const prior=previous;previous=undefined;
  const transition=b.phase==='implementation'&&prior?.phase==='tdd'&&!!b.activityPaths;
  const repair=b.phase==='repair'&&(prior?.phase==='implementation'||prior?.phase==='repair');
  if(prior?.key===key&&(transition||repair))return {id:prior.id,key,resume:true,phase:b.phase,previousPhase:prior.phase};
  return {id:randomUUID(),resume:false,key,phase:b.phase};
 }
 function finish(dispatch:SessionDispatch|undefined,reported:unknown,ok:boolean){
  if(!dispatch)return false;
  previous=undefined;
  if(!ok||reported!==dispatch.id)return false;
  previous={id:dispatch.id,key:dispatch.key,phase:dispatch.phase,resume:false};return true;
 }
 return {begin,finish};
}
