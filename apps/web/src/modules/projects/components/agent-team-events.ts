import {parseClaudeUsage} from '@agent/contracts';
import type {ActivityLogRow} from '../services/activity-log.service';
export type AgentEvent={slot:number;kind:string;body:string;row:ActivityLogRow};
// The planning host already stores sanitized public actions with a null activity.
// Project them onto the single planner slot without inventing a second invocation
// or recording usage again. Development retains the explicit slot attribution.
export function decodeAgentEvent(row:ActivityLogRow):AgentEvent|null{
 if(row.activityId===null){
  const body=row.message;
  const usage=parseClaudeUsage(body);
  if(usage?.phase==='plan')return {slot:1,kind:'USAGE',body,row};
  if(body.startsWith('[ACC] Detenido en '))return {slot:1,kind:'FAILED',body,row};
  if(body==='[ACC] Plan validado')return {slot:1,kind:'DONE',body:'Planificación validada',row};
  if(body==='[ACC] Planificando EDT con Pstack')return {slot:1,kind:'RUNNING',body:'Planificación EDT · Pstack',row};
  return {slot:1,kind:'LOG',body,row};
 }
 const match=/^\[(ACC|Claude|Pstack|CI local|TDD|Git)\] Agente (0[1-5]) \| (RUNNING|DONE|FAILED|LOG|USAGE) \| (.*)$/.exec(row.message);
 if(!match||match[3]!=='LOG'&&match[1]!=='ACC')return null;
 return {slot:Number(match[2]),kind:match[3],body:match[4],row};
}
