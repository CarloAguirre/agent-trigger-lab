import {randomUUID} from 'node:crypto';
import type {ClaudeEfficiency,ClaudeUsagePhase} from '@agent/contracts';
export type ReviewModel='sonnet'|'haiku';
export interface SessionDispatch {id:string;resume:boolean;key:string}
type Binding={cwd:string;paths:readonly string[];efficiency:ClaudeEfficiency;phase:ClaudeUsagePhase};
// Lifetime is one verified candidate/activity. Never accept an ID from a model,
// repo, operator conversation or another activity. TDD and readers are separate.
export function createWriterSession(){
 let previous:SessionDispatch|undefined;
 function begin(b:Binding):SessionDispatch|undefined{
  if(b.phase!=='implementation'&&b.phase!=='repair'){previous=undefined;return;}
  const key=JSON.stringify([b.cwd,b.paths,b.efficiency]);
  if(b.phase==='repair'&&previous?.key===key)return {...previous,resume:true};
  previous=undefined;
  return {id:randomUUID(),resume:false,key};
 }
 function finish(dispatch:SessionDispatch|undefined,reported:unknown,ok:boolean){
  if(!dispatch)return false;
  previous=undefined;
  if(!ok||reported!==dispatch.id)return false;
  previous={...dispatch,resume:false};return true;
 }
 return {begin,finish};
}
