import {isDeepStrictEqual} from 'node:util';
import type {AgentSlot,MultiAgentBinding,MultiAuthorizedActivity,MultiExecutionSnapshot,MultiLease,ScopedPlannedActivity,LocalCdCandidate} from '@agent/contracts';
import {advanceLease,fenceExecution,recordIntegrated,reserveReady,type MultiExecutionStore} from '../domain/execution-state.js';
import {verifyIntegrationCandidate,type CandidateObservation,type IntegrationPolicy} from '../domain/integration-policy.js';
import {scheduleMultiAgent} from '../domain/scheduler.js';
import type {createGithubActivityAdapter,PreparedCandidate,OperationFence,PrPolicyReader} from '../infrastructure/github-activity.js';
import type {createCandidateCdQueue} from './candidate-cd-queue.js';

type GitHubPort=ReturnType<typeof createGithubActivityAdapter>;
type CdPort=ReturnType<typeof createCandidateCdQueue>;
export interface CoordinatorSessions {
 slots():AgentSlot[];
 attach(agentId:string,context:MultiAuthorizedActivity):Promise<void>;
 complete(agentId:string,leaseId:string):Promise<void>;
 stop():void;
}
/** No default implementation: a trusted promoter must honor PR rules and
 * compare-and-swap exact integration base -> verified candidate. A merge API
 * that generates a different SHA cannot implement this contract safely. */
export type ExactPromoter=(observation:CandidateObservation,fence:OperationFence)=>Promise<string>;
export interface CoordinatorOptions {
 initial:MultiExecutionSnapshot;
 activities:ScopedPlannedActivity[];
 order:string[];
 policy:IntegrationPolicy;
 store:MultiExecutionStore;
 github:GitHubPort;
 sessions:CoordinatorSessions;
 cd:CdPort;
 readPolicy:PrPolicyReader;
 promote?:ExactPromoter;
 now?:()=>number;
 ttl?:number;
}
function check(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message)}
/** Experimental coordinator. Caller must hold ACC exclusive runtime ownership,
 * supply the current reviewed plan and initialize its durable state first.
 * No automatic recovery of in-flight GitHub operations or live capabilities.
 */
export function createMultiCoordinator(o:CoordinatorOptions){
 const {store,github,sessions,cd,readPolicy,promote}=o,now=o.now??Date.now,ttl=o.ttl??600000;
 const initial=structuredClone(o.initial),activities=structuredClone(o.activities),order=[...o.order],policy=structuredClone(o.policy);
 let state=initial,started=false,stopping=false,tail:Promise<unknown>=Promise.resolve();
 const prs=new Map<string,number>(),candidates=new Map<string,PreparedCandidate>();
 let waiting:'IDLE'|'WAITING_CI'|'WAITING_CD'|'WAITING_REVIEW'|'WAITING_PROMOTION'='IDLE';
 const task=(id:string)=>{const a=activities.find(x=>x.id===id);check(a,'Unknown activity');return a};
 const serial=<T>(fn:()=>Promise<T>):Promise<T>=>{const p=tail.then(fn);tail=p.catch(()=>{});return p};
 const slots=()=>sessions.slots();
 const binding=(l:MultiLease):MultiAgentBinding=>{
  const slot=slots().find(x=>x.id===l.agentId);check(slot,'Agent unavailable');
  return {projectId:state.projectId,executionId:state.executionId,proposalHash:state.proposalHash,repository:policy.repository,agentId:l.agentId,provider:slot.provider};
 };
 const context=(l:MultiLease):MultiAuthorizedActivity=>({...binding(l),lease:structuredClone(l),activity:structuredClone(task(l.activityId))});
 async function fence(){
  check(!stopping&&state.phase==='RUNNING'&&state.leases.every(l=>now()<l.expiresAt),'Execution fenced or expired');
  check(isDeepStrictEqual(await store.read(state.projectId),state),'Durable execution changed');
  check(!stopping,'Execution fenced');
 }
 async function save(next:MultiExecutionSnapshot){
  if(next===state)return;
  check(await store.compareAndSwap(state,next),'Concurrent execution update');state=next;
 }
 function revoke(){stopping=true;sessions.stop();cd.stop()}
 async function persistStop(){
  // Reload authoritative state: CAS may have committed before a lost response.
  const latest=await store.read(initial.projectId);
  if(!latest||latest.executionId!==initial.executionId||latest.proposalHash!==initial.proposalHash)throw Error('Execution ownership changed');
  state=latest;if(state.phase==='RUNNING')await save(fenceExecution(state,state.version,now(),true));
 }
 async function guarded<T>(fn:()=>Promise<T>){
  try{return await fn()}catch(e){revoke();await persistStop();throw e}
 }
 async function start(){
  return serial(()=>guarded(async()=>{
   check(!started&&!stopping&&state.version===0,'Start unavailable');
   await fence();await github.createIntegration(state,fence);await fence();started=true;
  }));
 }
 async function dispatchReady(){
  return serial(()=>guarded(async()=>{
   check(started,'Coordinator not started');await fence();
   const r=reserveReady(state,state.version,{activities,order,agents:slots()},now(),ttl);
   await save(r.snapshot);
   for(const l of r.leases){
    await fence();await github.createActivity(state,l,fence);await fence();
    await sessions.attach(l.agentId,context(l));await fence();
   }
   return r.leases.map(l=>({activityId:l.activityId,agentId:l.agentId,branch:l.branch}));
  }));
 }
 async function claim(c:MultiAuthorizedActivity){
  return serial(async()=>{
   try{
    check(started,'Coordinator not started');await fence();
    const l=state.leases.find(x=>x.leaseId===c.lease.leaseId);
    check(l&&isDeepStrictEqual(context(l),c),'Claim scope mismatch');
    await save(advanceLease(state,state.version,l.leaseId,l.agentId,'DEVELOPING',now()));
    await fence();return true;
   }catch{revoke();await persistStop();return false}
  });
 }
 async function tick(){
  return serial(()=>guarded(async()=>{
   check(started,'Coordinator not started');await fence();
   // Development remains concurrent; PR creation and integration are serialized.
   for(const l of [...state.leases]){
    if(state.records.find(r=>r.activityId===l.activityId)?.phase!=='DEVELOPING')continue;
    if(!await github.activityReady(state,l,task(l.activityId)))continue;
    await fence();
    const pr=await github.openPullRequest(state,l,task(l.activityId),fence);
    prs.set(l.leaseId,pr.number);
    await save(advanceLease(state,state.version,l.leaseId,l.agentId,'PR_OPEN',now()));
   }
   let l=state.leases.find(x=>state.records.some(r=>r.activityId===x.activityId&&r.phase==='INTEGRATING'));
   if(!l){
    l=order.map(id=>state.leases.find(x=>x.activityId===id&&state.records.some(r=>r.activityId===id&&r.phase==='PR_OPEN'))).find(x=>x!==undefined);
    if(!l){waiting='IDLE';return status()}
    await save(advanceLease(state,state.version,l.leaseId,l.agentId,'VERIFYING',now()));
    await save(advanceLease(state,state.version,l.leaseId,l.agentId,'INTEGRATING',now()));
    const pr=prs.get(l.leaseId);check(pr,'Missing PR observation');
    candidates.set(l.leaseId,await github.prepareCandidate(state,l,task(l.activityId),pr,fence));
   }
   const p=candidates.get(l.leaseId);check(p,'Candidate not recorded; reconcile');
   const result=await github.observeCandidate(state,l,task(l.activityId),p,readPolicy);
   if(result.phase==='WAITING_CI'){waiting='WAITING_CI';return status()}
   const observed=result.observation;
   const job:LocalCdCandidate={projectId:state.projectId,executionId:state.executionId,proposalHash:state.proposalHash,activityId:l.activityId,repository:policy.repository,branch:p.branch,commit:p.sha,runId:observed.ci.id,expiresAt:l.expiresAt};
   const local=cd.check(job);
   if(local.phase==='PENDING'){waiting='WAITING_CD';return status()}
   check(local.phase==='PASS','Candidate CD failed or unavailable');
   if(observed.pr.policy==='REVIEW_REQUIRED'||observed.pr.policy==='UNKNOWN'){waiting='WAITING_REVIEW';return status()}
   check(observed.pr.policy==='ALLOWED','PR policy blocked');
   const evidence:CandidateObservation={...observed,localCd:local.evidence};
   verifyIntegrationCandidate(state,l,task(l.activityId),policy,evidence);
   if(!promote){waiting='WAITING_PROMOTION';return status()}
   await fence();
   const sha=await promote(evidence,fence);
   await fence();
   const consumed=cd.consume(job);check(isDeepStrictEqual(consumed,local.evidence),'Candidate CD evidence changed');
   await save(recordIntegrated(state,state.version,l.leaseId,l.agentId,task(l.activityId),policy,evidence,sha,now()));
   await sessions.complete(l.agentId,l.leaseId);
   prs.delete(l.leaseId);candidates.delete(l.leaseId);waiting='IDLE';
   return status();
  }));
 }
 function status(){
  const schedule=scheduleMultiAgent({activities,order,agents:slots(),records:state.records,maxConcurrent:state.maxConcurrent});
  return {snapshot:structuredClone(state),waiting,eligible:stopping?[]:schedule.assignments,blocked:schedule.waiting,completed:schedule.completed};
 }
 function stop(){revoke();return serial(persistStop)}
 return {start,dispatchReady,claim,tick,status,stop};
}
