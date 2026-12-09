import {isDeepStrictEqual} from 'node:util';
import type {AgentSlot,MultiAgentBinding,MultiAuthorizedActivity,MultiExecutionSnapshot,MultiLease,ScopedPlannedActivity,LocalCdCandidate,MultiRemoteIntent,MultiRemoteResult} from '@agent/contracts';
import {advanceLease,fenceExecution,recordIntegrated,recordNativeIntegrated,reserveReady,integrationBranch,acceptMultiHuman,finishMultiExecution,type MultiExecutionStore} from '../domain/execution-state.js';
import {verifyIntegrationCandidate,type CandidateObservation,type IntegrationPolicy} from '../domain/integration-policy.js';
import {beginRemote,confirmRemote,remoteKey,pendingRemoteOperations,quarantinedNativeMerge} from '../domain/remote-journal.js';
import {candidateBranch} from '../domain/candidate-branch.js';
import {allLeasesLive,leaseDeadline,MAX_STAGE_MS,MAX_VERIFICATION_MS} from '../domain/timing.js';
import {scheduleMultiAgent} from '../domain/scheduler.js';
import type {createGithubActivityAdapter,PreparedCandidate,OperationFence,PrPolicyReader} from '../infrastructure/github-activity.js';
import type {createGithubNativeMergeAdapter} from '../infrastructure/github-native-merge.js';
import type {createCandidateCdQueue} from './candidate-cd-queue.js';

type GitHubPort=ReturnType<typeof createGithubActivityAdapter>;
type CdPort=ReturnType<typeof createCandidateCdQueue>;
export interface CoordinatorSessions {
 slots():AgentSlot[];
 attach(agentId:string,context:MultiAuthorizedActivity):Promise<void>;
 complete(agentId:string,leaseId:string):Promise<void>;
 stop():void|Promise<void>;
 refresh?():Promise<unknown>;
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
 /** Explicitly selected native PR quarantine policy; never combined with exact promoter. */
 native?:ReturnType<typeof createGithubNativeMergeAdapter>;
 now?:()=>number;
 ttl?:number;
 deadline?:number;
 verificationTtl?:number;
 ciTtl?:number;
 cdTtl?:number;
 assertOwned?:()=>void;
}
function check(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message)}
// Report only fixed, allowlisted internal messages. GitHub CLI errors can
// contain arguments, URLs or credentials; never return or log their raw text.
const safeReasons=new Set(['Agent session revoked or changed','Agent session regressed','Agent session inventory changed','Agent attachment unavailable','MCP multi-agent unavailable','Base or CI changed','Integration base changed; reconcile','Branch creation not confirmed; reconcile','Branch changed; reconcile','Unexpected Git ref','Invalid GitHub response','Concurrent execution update','Durable execution changed','Execution fenced or expired','Execution authorization expired','Execution fenced','Lease not authorized','Claim scope mismatch','Candidate CD failed or unavailable','Merged CD failed or unavailable','PR policy blocked','Panel preflight deadline expired','Run stopped or expired','Invalid event time','Reviewed project revision changed','Invalid persisted lease','Invalid multi-agent transition identity','Invalid remote journal append','Remote operation unresolved','Verification budget expired: PRE_CI','Verification budget expired: PRE_CD','Verification budget expired: POST_CI','Verification budget expired: POST_CD']);
export function safeMultiFailure(stage:string,e:unknown,at:number){
 const reason=e instanceof Error&&safeReasons.has(e.message)?e.message:e instanceof Error&&(e.name==='TimeoutError'||e.name==='AbortError')?'LOCAL_TIMEOUT':'UNCLASSIFIED_FAILURE';
 return {stage,reason,at};
}
/** Experimental coordinator. Caller must hold ACC exclusive runtime ownership,
 * supply the current reviewed plan and initialize its durable state first.
 * No automatic recovery of in-flight GitHub operations or live capabilities.
 */
export function createMultiCoordinator(o:CoordinatorOptions){
 const {store,github,sessions,cd,readPolicy,promote,native}=o,now=o.now??Date.now,ttl=o.ttl??600000;
 const initial=structuredClone(o.initial),activities=structuredClone(o.activities),order=[...o.order],policy=structuredClone(o.policy);
 check(!(promote&&native),'Choose one promotion policy');
 const verificationTtl=o.verificationTtl,ciTtl=o.ciTtl??MAX_STAGE_MS,cdTtl=o.cdTtl??MAX_STAGE_MS;
 check((verificationTtl===undefined||Number.isSafeInteger(verificationTtl)&&verificationTtl>0&&verificationTtl<=MAX_VERIFICATION_MS)&&[ciTtl,cdTtl].every(v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_STAGE_MS),'Invalid phase budgets');
 let state=initial,started=false,stopping=false,tail:Promise<unknown>=Promise.resolve();
 let revocation:Promise<boolean>|undefined,sessionRevocationConfirmed:boolean|null=null;
 let stage='INITIALIZE',failure:ReturnType<typeof safeMultiFailure>|null=null;
 function remember(e:unknown){if(!failure){failure=safeMultiFailure(stage,e,now());console.warn('[ACC v9] '+failure.stage+': '+failure.reason)}}
 const prs=new Map<string,{number:number;headSha:string}>(),candidates=new Map<string,PreparedCandidate>();
 type Stage='PRE_CI'|'PRE_CD'|'POST_CI'|'POST_CD';
 const clocks=new Map<string,number>();
 const clockKey=(l:MultiLease,stage:Stage)=>l.leaseId+':'+stage;
 function clock(l:MultiLease,stage:Stage){
  const key=clockKey(l,stage),limit=clocks.get(key)??Math.min(leaseDeadline(state,l),o.deadline??Infinity,now()+(stage.endsWith('_CI')?ciTtl:cdTtl));
  clocks.set(key,limit);check(now()<limit,'Verification budget expired: '+stage);return limit;
 }
 function ciClock(l:MultiLease,ci:Stage,cd:Stage){if(!clocks.has(clockKey(l,cd)))clock(l,ci)}
 let waiting:'IDLE'|'WAITING_CI'|'WAITING_CD'|'WAITING_REVIEW'|'WAITING_PROMOTION'|'WAITING_MERGED_CI'|'WAITING_MERGED_CD'='IDLE';
 const task=(id:string)=>{const a=activities.find(x=>x.id===id);check(a,'Unknown activity');return a};
 const serial=<T>(fn:()=>Promise<T>):Promise<T>=>{const p=tail.then(fn);tail=p.catch(()=>{});return p};
 const slots=()=>sessions.slots();
 const binding=(l:MultiLease):MultiAgentBinding=>{
  const slot=slots().find(x=>x.id===l.agentId);check(slot,'Agent unavailable');
  return {projectId:state.projectId,executionId:state.executionId,proposalHash:state.proposalHash,repository:policy.repository,agentId:l.agentId,provider:slot.provider};
 };
 const context=(l:MultiLease):MultiAuthorizedActivity=>({...binding(l),lease:structuredClone(l),activity:structuredClone(task(l.activityId))});
 async function fence(){
  o.assertOwned?.();
  check(o.deadline===undefined||now()<o.deadline,'Execution authorization expired');
  check(!stopping&&state.phase==='RUNNING'&&allLeasesLive(state,now()),'Execution fenced or expired');
  check(isDeepStrictEqual(await store.read(state.projectId),state),'Durable execution changed');
  o.assertOwned?.();check(!stopping,'Execution fenced');
 }
 async function save(next:MultiExecutionSnapshot){
  if(next===state)return;
  check(await store.compareAndSwap(state,next),'Concurrent execution update');state=next;
 }
 async function begin(intent:MultiRemoteIntent){await fence();await save(beginRemote(state,intent,now()));await fence();}
 async function confirm(key:string,result:MultiRemoteResult){await fence();await save(confirmRemote(state,key,result,now()));}
 function revoke(){
  stopping=true;cd.stop();
  return revocation??=Promise.resolve().then(()=>sessions.stop()).then(()=>sessionRevocationConfirmed=true,()=>sessionRevocationConfirmed=false);
 }
 async function persistStop(){
  // Reload authoritative state: CAS may have committed before a lost response.
  const latest=await store.read(initial.projectId);
  if(!latest||latest.executionId!==initial.executionId||latest.proposalHash!==initial.proposalHash)throw Error('Execution ownership changed');
  state=latest;if(state.phase==='RUNNING')await save(fenceExecution(state,state.version,now(),true));
 }
 async function guarded<T>(operation:string,fn:()=>Promise<T>){
  stage=operation;
  try{return await fn()}catch(e){remember(e);const stopped=revoke();try{await persistStop()}finally{await stopped}throw e}
 }
 async function start(){
  return serial(()=>guarded('START',async()=>{
   check(!started&&!stopping&&state.version===0,'Start unavailable');
   stage='START_SESSION_CHECK';await sessions.refresh?.();
   stage='CREATE_INTEGRATION_REF';const key=remoteKey('INTEGRATION_REF',state.executionId);
   await begin({kind:'INTEGRATION_REF',key,branch:integrationBranch(state.projectId),baseSha:state.integrationSha});
   const r=await github.createIntegration(state,fence);
   check(r.branch===integrationBranch(state.projectId),'Wrong integration ref');
   await confirm(key,{sha:r.sha});started=true;
  }));
 }
 async function finalizeIfComplete(){
  const input={activities,order,agents:slots()};
  if(scheduleMultiAgent({...input,records:state.records,maxConcurrent:state.maxConcurrent}).completed){await save(finishMultiExecution(state,state.version,input,now()));await revoke();}
 }
 async function dispatchReady(){
  return serial(()=>guarded('DISPATCH',async()=>{
   check(started,'Coordinator not started');await fence();
   stage='DISPATCH_SESSION_CHECK';await sessions.refresh?.();await fence();
   // No GitHub calls may queue ahead of a published but unclaimed lease.
   if(quarantinedNativeMerge(state)||state.records.some(r=>r.phase==='RESERVED'))return [];
   stage='RESERVE_ACTIVITIES';
   const at=now(),duration=Math.min(ttl,o.deadline===undefined?ttl:o.deadline-at);
   const r=reserveReady(state,state.version,{activities,order,agents:slots()},at,duration);
   await save(r.snapshot);
   // Prepare and confirm every ref before publishing any work. The only
   // remaining serial work after the first attach is bounded local I/O.
   for(const l of r.leases){
    stage='CREATE_ACTIVITY_REF';const key=remoteKey('ACTIVITY_REF',l.leaseId);
    await begin({kind:'ACTIVITY_REF',key,leaseId:l.leaseId,activityId:l.activityId,branch:l.branch,baseSha:l.baseSha});
    const r=await github.createActivity(state,l,fence);check(r.branch===l.branch,'Wrong activity ref');
    stage='CONFIRM_ACTIVITY_REF';await confirm(key,{sha:r.sha});
   }
   for(const l of r.leases){stage='ATTACH_ACTIVITY';await sessions.attach(l.agentId,context(l));await fence();}
   return r.leases.map(l=>({activityId:l.activityId,agentId:l.agentId,branch:l.branch}));
  }));
 }
 async function claim(c:MultiAuthorizedActivity){
  return serial(async()=>{
   stage='CLAIM_ACTIVITY';
   try{
    check(started,'Coordinator not started');await fence();
    const l=state.leases.find(x=>x.leaseId===c.lease.leaseId);
    check(l&&isDeepStrictEqual(context(l),c),'Claim scope mismatch');
    await save(advanceLease(state,state.version,l.leaseId,l.agentId,'DEVELOPING',now()));
    await fence();return true;
   }catch(e){remember(e);const stopped=revoke();try{await persistStop()}finally{await stopped}return false}
  });
 }
 async function afterIntegration(l:MultiLease){
  await sessions.complete(l.agentId,l.leaseId);
  prs.delete(l.leaseId);candidates.delete(l.leaseId);for(const stage of ['PRE_CI','PRE_CD','POST_CI','POST_CD'] as const)clocks.delete(clockKey(l,stage));waiting='IDLE';
  await finalizeIfComplete();return status();
 }
 async function verifyQuarantine(o:MultiRemoteIntent){
  check(native,'Native merge adapter unavailable');
  const l=state.leases.find(x=>x.leaseId===o.leaseId),confirmation=state.remoteJournal.find(e=>e.state==='CONFIRMED'&&e.key===o.key);
  check(l&&confirmation?.state==='CONFIRMED','Native merge outcome uncertain; reconcile');
  const sha=confirmation.result.sha;
  ciClock(l,'POST_CI','POST_CD');
  const result=await native.observe(state,l,task(l.activityId),o,sha);
  ciClock(l,'POST_CI','POST_CD');
  if(result.phase==='WAITING_CI'){check(!clocks.has(clockKey(l,'POST_CD')),'Merged CI evidence regressed');waiting='WAITING_MERGED_CI';return status()}
  const job:LocalCdCandidate={projectId:state.projectId,executionId:state.executionId,proposalHash:state.proposalHash,activityId:l.activityId,repository:policy.repository,branch:integrationBranch(state.projectId),commit:sha,runId:result.observation.ci.id,expiresAt:clock(l,'POST_CD')};
  const local=cd.check(job);
  if(local.phase==='PENDING'){waiting='WAITING_MERGED_CD';return status()}
  check(local.phase==='PASS','Merged CD failed or unavailable');
  // Re-read the actual remote result after local evidence is available.
  const final=await native.observe(state,l,task(l.activityId),o,sha);
  check(final.phase==='CI_VERIFIED'&&isDeepStrictEqual(final.observation,result.observation),'Merged evidence changed');
  clock(l,'POST_CD');await fence();
  const next=recordNativeIntegrated(state,state.version,l.leaseId,l.agentId,task(l.activityId),policy,final.observation,local.evidence,now());
  const consumed=cd.consume(job);check(isDeepStrictEqual(consumed,local.evidence),'Merged CD evidence changed');
  await save(next);return afterIntegration(l);
 }
 async function tick(){
  return serial(()=>guarded('TICK',async()=>{
   check(started,'Coordinator not started');await fence();
   stage='TICK_SESSION_CHECK';await sessions.refresh?.();await fence();
   // Claims share the serial CAS lane; never start slow GitHub I/O while
   // an announced lease is waiting for its durable claim.
   if(state.records.some(r=>r.phase==='RESERVED'))return status();
   stage='VERIFY_AND_INTEGRATE';const quarantine=quarantinedNativeMerge(state);if(quarantine)return verifyQuarantine(quarantine);
   // Development remains concurrent; PR creation and integration are serialized.
   for(const l of [...state.leases]){
    if(state.records.find(r=>r.activityId===l.activityId)?.phase!=='DEVELOPING')continue;
    const head=await github.activityReady(state,l,task(l.activityId));if(!head)continue;
    const key=remoteKey('PR_OPEN',l.leaseId);
    await begin({kind:'PR_OPEN',key,leaseId:l.leaseId,activityId:l.activityId,branch:l.branch,baseSha:state.integrationSha,headSha:head});
    const pr=await github.openPullRequest(state,l,task(l.activityId),fence,head);
    await confirm(key,{sha:pr.baseSha,headSha:pr.headSha,prNumber:pr.number});
    prs.set(l.leaseId,{number:pr.number,headSha:pr.headSha});
    const at=now(),verifyUntil=verificationTtl===undefined?undefined:Math.min(at+verificationTtl,o.deadline??Infinity);
    await save(advanceLease(state,state.version,l.leaseId,l.agentId,'PR_OPEN',at,verifyUntil));
   }
   let l=state.leases.find(x=>state.records.some(r=>r.activityId===x.activityId&&r.phase==='INTEGRATING'));
   if(!l){
    l=order.map(id=>state.leases.find(x=>x.activityId===id&&state.records.some(r=>r.activityId===id&&r.phase==='PR_OPEN'))).find(x=>x!==undefined);
    if(!l){waiting='IDLE';return status()}
    await save(advanceLease(state,state.version,l.leaseId,l.agentId,'VERIFYING',now()));
    await save(advanceLease(state,state.version,l.leaseId,l.agentId,'INTEGRATING',now()));
    const pr=prs.get(l.leaseId);check(pr,'Missing PR observation');
    const branch=candidateBranch(state.projectId,l,state.integrationSha,pr.headSha),key=remoteKey('CANDIDATE',l.leaseId);
    await begin({kind:'CANDIDATE',key,leaseId:l.leaseId,activityId:l.activityId,branch,baseSha:state.integrationSha,headSha:pr.headSha,prNumber:pr.number});
    const p=await github.prepareCandidate(state,l,task(l.activityId),pr.number,fence,pr.headSha);
    check(p.branch===branch&&p.integrationBase===state.integrationSha&&p.activityHead===pr.headSha&&p.prNumber===pr.number,'Candidate identity mismatch');
    await confirm(key,{sha:p.sha});candidates.set(l.leaseId,p);
   }
   const p=candidates.get(l.leaseId);check(p,'Candidate not recorded; reconcile');
   ciClock(l,'PRE_CI','PRE_CD');
   const result=await github.observeCandidate(state,l,task(l.activityId),p,readPolicy);
   ciClock(l,'PRE_CI','PRE_CD');
   if(result.phase==='WAITING_CI'){check(!clocks.has(clockKey(l,'PRE_CD')),'Candidate CI evidence regressed');waiting='WAITING_CI';return status()}
   const observed=result.observation;
   const job:LocalCdCandidate={projectId:state.projectId,executionId:state.executionId,proposalHash:state.proposalHash,activityId:l.activityId,repository:policy.repository,branch:p.branch,commit:p.sha,runId:observed.ci.id,expiresAt:clock(l,'PRE_CD')};
   const local=cd.check(job);
   if(local.phase==='PENDING'){waiting='WAITING_CD';return status()}
   check(local.phase==='PASS','Candidate CD failed or unavailable');
   if(observed.pr.policy==='REVIEW_REQUIRED'||observed.pr.policy==='UNKNOWN'){waiting='WAITING_REVIEW';return status()}
   check(observed.pr.policy==='ALLOWED','PR policy blocked');
   const evidence:CandidateObservation={...observed,localCd:local.evidence};
   verifyIntegrationCandidate(state,l,task(l.activityId),policy,evidence);
   if(native){
    const tree=await native.prepareTree(state,l,task(l.activityId),p),key=remoteKey('NATIVE_MERGE',l.leaseId);
    const intent:MultiRemoteIntent={kind:'NATIVE_MERGE',key,leaseId:l.leaseId,activityId:l.activityId,branch:p.branch,baseSha:p.integrationBase,headSha:p.activityHead,prNumber:p.prNumber,candidateSha:p.sha,candidateTreeSha:tree,ciRunId:observed.ci.id,localCd:local.evidence};
    clock(l,'PRE_CD');await begin(intent);
    const consumed=cd.consume(job);check(isDeepStrictEqual(consumed,local.evidence),'Candidate CD evidence changed');
    const sha=await native.merge(state,l,task(l.activityId),intent,async()=>{clock(l!,'PRE_CD');await fence()});
    await confirm(key,{sha});
    waiting='WAITING_MERGED_CI';return status();
   }
   if(!promote){waiting='WAITING_PROMOTION';return status()}
   const key=remoteKey('PROMOTION',l.leaseId);
   await begin({kind:'PROMOTION',key,leaseId:l.leaseId,activityId:l.activityId,branch:p.branch,baseSha:p.integrationBase,headSha:p.activityHead,prNumber:p.prNumber,candidateSha:p.sha,ciRunId:observed.ci.id,localCd:local.evidence});
   const sha=await promote(evidence,fence);
   await confirm(key,{sha});
   const consumed=cd.consume(job);check(isDeepStrictEqual(consumed,local.evidence),'Candidate CD evidence changed');
   await save(recordIntegrated(state,state.version,l.leaseId,l.agentId,task(l.activityId),policy,evidence,sha,now()));
   return afterIntegration(l);
  }));
 }
 function status(){
  const schedule=scheduleMultiAgent({activities,order,agents:slots(),records:state.records,maxConcurrent:state.maxConcurrent});
  return {snapshot:structuredClone(state),waiting,eligible:stopping||quarantinedNativeMerge(state)?[]:schedule.assignments,blocked:schedule.waiting,completed:schedule.completed,failure,sessionRevocationConfirmed,pendingRemote:pendingRemoteOperations(state).map(e=>structuredClone(e.operation))};
 }
 /** Internal supervisor-only method; not an MCP tool. */
 async function acceptHuman(activityId:string,evidence:string){
  return serial(async()=>{
   check(started,'Coordinator not started');await fence();
   const input={activities,order,agents:slots()};
   const next=acceptMultiHuman(state,state.version,input,activityId,evidence,now());
   await save(next);
   await finalizeIfComplete();
   return status();
  });
 }
 function stop(){const stopped=revoke();return serial(async()=>{try{await persistStop()}finally{await stopped}check(sessionRevocationConfirmed===true,'Session revocation not confirmed; execution fenced')})}
 return {start,dispatchReady,claim,tick,status,stop,acceptHuman};
}
