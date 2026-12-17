import {claudeUsagePrefix} from '@agent/contracts';
import type {ProgressSink} from './progress.mjs';
export const teamRoles=['Diseño técnico','QA y pruebas','Seguridad y límites','Integración','Revisión de código'] as const;
export function validateTeamCapacity(value:number):number{
 if(!Number.isInteger(value)||value<1||value>5)throw Error('Invalid agent capacity');
 return value;
}
const number=(id:number)=>String(id).padStart(2,'0');
export function teamState(emit:ProgressSink,id:number,state:'RUNNING'|'DONE'|'FAILED',label:string){
 emit('[ACC] Agente '+number(id)+' | '+state+' | '+label);
}
export function teamSink(emit:ProgressSink,id:number):ProgressSink{
 return message=>{
  // Raw usage must remain present exactly once for the existing project totals.
  // The tagged copy is for attribution only and cannot match the accounting prefix.
  if(message.startsWith(claudeUsagePrefix)){emit(message);emit('[ACC] Agente '+number(id)+' | USAGE | '+message);return}
  if(message.startsWith('[ACC] Eficiencia Claude v1 | ')||message.startsWith('[ACC] ACC-EFF-001 · '))emit(message);
  const prefix=/^\[[^\]]+\] /.exec(message)?.[0]??'[ACC] ';
  const body=message.startsWith(prefix)?message.slice(prefix.length):message;
  const tagged=prefix+'Agente '+number(id)+' | LOG | ';
  emit(tagged+body.slice(0,400-tagged.length));
 };
}
type SpecialistRunner=(role:string,emit:ProgressSink)=>Promise<unknown>;
// All processes share the same cancellation signal via the caller. Wait for
// every reader to exit, including failures, before permitting any writer.
export async function runReviewTeam(capacity:number,run:SpecialistRunner,emit:ProgressSink,roles:readonly typeof teamRoles[number][]=teamRoles.slice(0,capacity-1)):Promise<string>{
 validateTeamCapacity(capacity);
 if(roles.length>capacity-1||new Set(roles).size!==roles.length||roles.some(role=>!teamRoles.includes(role)))throw Error('Invalid specialist assignment');
 if(!roles.length)return '';
 const settled=await Promise.allSettled(roles.map(async(role,index)=>{
  const id=index+2;teamState(emit,id,'RUNNING',role);
  try{
   const result=await run(role,teamSink(emit,id));
   if(typeof result!=='string'||!result.trim())throw Error('Empty specialist response');
   teamState(emit,id,'DONE',role);
   return {role,advice:result.slice(0,3000)};
  }catch(error){teamState(emit,id,'FAILED',role);throw error}
 }));
 if(settled.some(x=>x.status==='rejected'))throw Error('Claude specialist review failed; no writes authorized');
 return JSON.stringify(settled.flatMap(x=>x.status==='fulfilled'?[x.value]:[]));
}
