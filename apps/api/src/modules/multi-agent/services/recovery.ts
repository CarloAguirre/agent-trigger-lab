import type {MultiExecutionSnapshot,MultiRemoteIntent} from '@agent/contracts';
import {fenceExecution,type MultiExecutionStore} from '../domain/execution-state.js';
import {validateRemoteJournal} from '../domain/remote-journal.js';

export type RecoveryFinding='MATCH'|'PARTIAL'|'MISMATCH'|'UNKNOWN';
export interface RecoveryObservation {key:string;finding:RecoveryFinding;observedSha?:string;prNumber?:number}
export type ReadRemoteOperation=(s:MultiExecutionSnapshot,o:MultiRemoteIntent)=>Promise<RecoveryObservation>;
export function reconciliationTargets(s:MultiExecutionSnapshot){
 validateRemoteJournal(s);
 const done=new Set(s.remoteJournal.filter(e=>e.state==='CONFIRMED').map(e=>e.key));
 const integrated=new Set(s.integrations.map(e=>e.leaseId));
 return s.remoteJournal.flatMap(e=>e.state==='INTENT'&&(!done.has(e.operation.key)||(e.operation.kind==='PROMOTION'||e.operation.kind==='NATIVE_MERGE')&&!integrated.has(e.operation.leaseId!))?[structuredClone(e.operation)]:[]);
}
/** Restart never restores old model/view credentials, replays a mutation or
 * releases a reservation. A supervisor can inspect these read-only findings. */
export async function recoverInterruptedMultiExecution(store:MultiExecutionStore,projectId:string,readRemote:ReadRemoteOperation,revoke:()=>void,now=Date.now){
 revoke();
 let s=await store.read(projectId);
 if(!s)return null;
 if(s.phase==='RUNNING'){
  const next=fenceExecution(s,s.version,now(),true);
  if(!await store.compareAndSwap(s,next))throw Error('Execution changed during recovery');
  s=next;
 }
 const observations:RecoveryObservation[]=[];
 for(const target of reconciliationTargets(s)){
  try{
   const o=await readRemote(s,target);
   if(o.key!==target.key||!['MATCH','PARTIAL','MISMATCH','UNKNOWN'].includes(o.finding))throw Error('Invalid observation');
   observations.push(o);
  }catch{observations.push({key:target.key,finding:'UNKNOWN'})}
 }
 return {snapshot:structuredClone(s),observations,requiresSupervisor:s.phase!=='COMPLETED'};
}
