import {createHash,randomUUID} from 'node:crypto';
import {isSha,type MultiExecutionSnapshot,type MultiScheduleInput,type MultiLease,type MultiActivityRecord,type MultiAuditEvent,type ScopedPlannedActivity} from '@agent/contracts';
import {allLeasesLive,leaseDeadline,validVerificationDeadline} from './timing.js';
import {quarantinedNativeMerge} from './remote-journal.js';
import {verifyNativeMergeCompletion} from './native-merge-policy.js';
import {scheduleMultiAgent} from './scheduler.js';
import {verifyIntegrationCandidate,type IntegrationPolicy,type CandidateObservation} from './integration-policy.js';

const uuid=(v:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=(v:string)=>/^[a-f0-9]{64}$/.test(v);
const active=new Set(['RESERVED','DEVELOPING','PR_OPEN','VERIFYING','INTEGRATING','RECONCILING']);
type PlanInput=Pick<MultiScheduleInput,'activities'|'order'|'agents'>;
function requireState(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message)}
function atVersion(s:MultiExecutionSnapshot,expected:number,now:number){
 requireState(s.version===expected,'Stale execution version');
 requireState(Number.isSafeInteger(now)&&now>=0&&now>=(s.audit.at(-1)?.at??0),'Invalid event time');
}
export function integrationBranch(projectId:string){requireState(uuid(projectId),'Invalid project identity');return 'experiment/integration-'+projectId}
export function activityBranch(projectId:string,activityId:string,attempt:number){
 requireState(uuid(projectId)&&!!activityId&&Number.isSafeInteger(attempt)&&attempt>0,'Invalid branch identity');
 // Full digest keeps arbitrary EDT IDs out of branch syntax.
 const id=createHash('sha256').update(activityId).digest('hex');
 return 'experiment/activity-'+projectId+'/'+id+'/'+attempt;
}
export function initialMultiExecution(projectId:string,executionId:string,proposalHash:string,integrationSha:string,maxConcurrent:1|2):MultiExecutionSnapshot{
 requireState(uuid(projectId)&&uuid(executionId)&&hash(proposalHash)&&isSha(integrationSha)&&(maxConcurrent===1||maxConcurrent===2),'Invalid execution identity');
 return {schema:3,projectId,executionId,proposalHash,integrationSha,maxConcurrent,phase:'RUNNING',version:0,records:[],leases:[],audit:[],integrations:[],remoteJournal:[],humanEvidence:[]};
}
function replaceRecord(s:MultiExecutionSnapshot,r:MultiActivityRecord){
 return [...s.records.filter(x=>x.activityId!==r.activityId),r];
}
export function appendMultiEvent(s:MultiExecutionSnapshot,action:MultiAuditEvent['action'],now:number,patch:Partial<MultiExecutionSnapshot>,lease?:MultiLease,activityId?:string):MultiExecutionSnapshot{
 const version=s.version+1;
 return {...s,...patch,version,audit:[...s.audit,{version,at:now,action,...(lease?{activityId:lease.activityId,leaseId:lease.leaseId}:activityId?{activityId}:{})}]};
}
export function reserveReady(s:MultiExecutionSnapshot,expected:number,input:PlanInput,now:number,ttl:number,makeId=randomUUID){
 atVersion(s,expected,now);requireState(s.phase==='RUNNING','Execution is not running');
 requireState(Number.isSafeInteger(ttl)&&ttl>0&&ttl<=600000,'Invalid lease duration');
 requireState(allLeasesLive(s,now),'Expired lease requires reconciliation');
 const confirmed=new Set(s.remoteJournal.filter(e=>e.state==='CONFIRMED').map(e=>e.key));
 requireState(s.remoteJournal.every(e=>e.state!=='INTENT'||confirmed.has(e.operation.key))&&!quarantinedNativeMerge(s),'Remote operation unresolved');
 const selection=scheduleMultiAgent({...input,records:s.records,maxConcurrent:s.maxConcurrent});
 let next=s;
 const leases:MultiLease[]=[];
 for(const assignment of selection.assignments){
  const attempt=(next.records.find(r=>r.activityId===assignment.activityId)?.attempt??0)+1;
  const lease:MultiLease={leaseId:makeId(),activityId:assignment.activityId,agentId:assignment.agentId,attempt,baseSha:s.integrationSha,branch:activityBranch(s.projectId,assignment.activityId,attempt),expiresAt:now+ttl};
  requireState(uuid(lease.leaseId)&&!next.leases.some(l=>l.leaseId===lease.leaseId)&&!next.audit.some(a=>a.leaseId===lease.leaseId),'Duplicate or invalid lease identity');
  const record:MultiActivityRecord={activityId:lease.activityId,agentId:lease.agentId,phase:'RESERVED',attempt,baseSha:lease.baseSha,branch:lease.branch};
  next=appendMultiEvent(next,'RESERVE',now,{records:replaceRecord(next,record),leases:[...next.leases,lease]},lease);leases.push(lease);
 }
 return {snapshot:next,leases};
}
function owned(s:MultiExecutionSnapshot,leaseId:string,agentId:string,now:number){
 requireState(s.phase==='RUNNING','Execution is not running');
 const lease=s.leases.find(l=>l.leaseId===leaseId&&l.agentId===agentId);
 requireState(lease&&now<leaseDeadline(s,lease),'Lease unavailable');
 requireState(allLeasesLive(s,now),'Expired lease requires reconciliation');
 const record=s.records.find(r=>r.activityId===lease.activityId);
 requireState(record&&active.has(record.phase)&&record.agentId===agentId&&record.attempt===lease.attempt,'Lease record mismatch');
 return {lease,record};
}
const transitions={RESERVED:'DEVELOPING',DEVELOPING:'PR_OPEN',PR_OPEN:'VERIFYING',VERIFYING:'INTEGRATING'} as const;
const actions={DEVELOPING:'CLAIM',PR_OPEN:'PR_OPEN',VERIFYING:'VERIFYING',INTEGRATING:'INTEGRATING'} as const;
type NextPhase=keyof typeof actions;
/** Called only by an authorized service after its external operation is verified.
 * The lease ID alone does not authenticate the caller.
 */
export function advanceLease(s:MultiExecutionSnapshot,expected:number,leaseId:string,agentId:string,phase:NextPhase,now:number,verificationDeadline?:number){
 atVersion(s,expected,now);const {lease,record}=owned(s,leaseId,agentId,now);
 requireState(Object.hasOwn(transitions,record.phase)&&transitions[record.phase as keyof typeof transitions]===phase,'Invalid activity transition');
 if(phase==='INTEGRATING')requireState(!s.records.some(r=>r.phase==='INTEGRATING'),'Integration queue is busy');
 if(verificationDeadline!==undefined)requireState(phase==='PR_OPEN'&&validVerificationDeadline(now,verificationDeadline)&&now<lease.expiresAt&&s.remoteJournal.some(e=>e.state==='CONFIRMED'&&e.key==='PR_OPEN:'+lease.leaseId),'Invalid supervisor verification window');
 const next=appendMultiEvent(s,actions[phase],now,{records:replaceRecord(s,{...record,phase})},lease);
 if(verificationDeadline!==undefined)next.audit[next.audit.length-1]={...next.audit.at(-1)!,verificationDeadline};
 return next;
}
export function fenceExecution(s:MultiExecutionSnapshot,expected:number,now:number,stop=false){
 atVersion(s,expected,now);
 requireState(s.phase==='RUNNING','Execution is not running');
 requireState(stop||!allLeasesLive(s,now),'No expired lease');
 // All outstanding operations may still be in flight. Retain every reservation.
 const records=s.records.map(r=>active.has(r.phase)?{...r,phase:'RECONCILING' as const}:r);
 return appendMultiEvent(s,stop?'STOP':'RECONCILE',now,{phase:stop?'STOPPED':'RECONCILING',records});
}
/** Cancellation is a trusted reconciliation outcome, never a timer-driven release.
 * A service must first verify remote branch/PR state and revoke the old capability.
 */
export function cancelReconciledLease(s:MultiExecutionSnapshot,expected:number,leaseId:string,now:number){
 atVersion(s,expected,now);requireState(s.phase==='STOPPED'||s.phase==='RECONCILING','Reconciliation required');
 const lease=s.leases.find(l=>l.leaseId===leaseId);requireState(lease,'Lease unavailable');
 const record=s.records.find(r=>r.activityId===lease.activityId);requireState(record?.phase==='RECONCILING','Activity not reconciling');
 return appendMultiEvent(s,'CANCEL',now,{records:replaceRecord(s,{...record,phase:'CANCELLED'}),leases:s.leases.filter(l=>l.leaseId!==leaseId)},lease);
}
// Storage port: implementations must atomically compare the persisted version
// and plan binding, append the event history, and reject stale writers.
export interface MultiExecutionStore {
 read(projectId:string):Promise<MultiExecutionSnapshot|null>;
 compareAndSwap(previous:MultiExecutionSnapshot,next:MultiExecutionSnapshot):Promise<boolean>;
}

/** Called only after the fenced promotion returns and the adapter observes
 * the exact verified candidate on the integration ref. A different merge SHA
 * requires reconciliation; do not release reservations on ambiguous delivery.
 */
export function recordIntegrated(s:MultiExecutionSnapshot,expected:number,leaseId:string,agentId:string,task:ScopedPlannedActivity,policy:IntegrationPolicy,observedBefore:CandidateObservation,observedAfterSha:string,now:number){
 atVersion(s,expected,now);const {lease,record}=owned(s,leaseId,agentId,now);
 requireState(record.phase==='INTEGRATING','Integration not reserved');
 const evidence=verifyIntegrationCandidate(s,lease,task,policy,observedBefore);
 requireState(observedAfterSha===evidence.candidateSha,'Promotion SHA mismatch; reconcile');
 return appendMultiEvent(s,'INTEGRATED',now,{integrationSha:evidence.candidateSha,
  records:replaceRecord(s,{...record,phase:'INTEGRATED'}),leases:s.leases.filter(l=>l.leaseId!==leaseId),
  integrations:[...s.integrations,{...evidence,integratedAt:now}]},lease);
}

/** Human acceptance originates in an authenticated dashboard action, never from an agent. */
export function acceptMultiHuman(s:MultiExecutionSnapshot,expected:number,input:PlanInput,activityId:string,evidence:string,now:number){
 atVersion(s,expected,now);requireState(s.phase==='RUNNING'&&allLeasesLive(s,now),'Execution is not running');
 const confirmed=new Set(s.remoteJournal.filter(e=>e.state==='CONFIRMED').map(e=>e.key));
 requireState(s.remoteJournal.every(e=>e.state!=='INTENT'||confirmed.has(e.operation.key))&&!quarantinedNativeMerge(s),'Remote operation unresolved');
 const task=input.activities.find(a=>a.id===activityId);
 const selected=scheduleMultiAgent({...input,records:s.records,maxConcurrent:s.maxConcurrent});
 requireState(task&&task.mode!=='AGENT'&&task.paths.length===0&&selected.waiting.some(w=>w.activityId===activityId&&w.reason==='HUMAN'),'Human checkpoint not ready');
 requireState(typeof evidence==='string'&&evidence.trim()===evidence&&evidence.length>=1&&evidence.length<=2000,'Human evidence required');
 return appendMultiEvent(s,'HUMAN_ACCEPTED',now,{records:replaceRecord(s,{activityId,phase:'HUMAN_ACCEPTED'}),humanEvidence:[...s.humanEvidence,{activityId,evidence,at:now}]},undefined,activityId);
}
export function finishMultiExecution(s:MultiExecutionSnapshot,expected:number,input:PlanInput,now:number){
 atVersion(s,expected,now);requireState(s.phase==='RUNNING'&&!s.leases.length,'Execution has active leases');
 requireState(scheduleMultiAgent({...input,records:s.records,maxConcurrent:s.maxConcurrent}).completed,'Plan not completed');
 const confirmations=new Set(s.remoteJournal.filter(e=>e.state==='CONFIRMED').map(e=>e.key));
 requireState(s.remoteJournal.every(e=>e.state!=='INTENT'||confirmations.has(e.operation.key)),'Remote operation unresolved');
 return appendMultiEvent(s,'PROJECT_COMPLETED',now,{phase:'COMPLETED'});
}

/** Only a trusted native-merge observer can release quarantined work. */
export function recordNativeIntegrated(s:MultiExecutionSnapshot,expected:number,leaseId:string,agentId:string,task:ScopedPlannedActivity,policy:IntegrationPolicy,observed:import('./native-merge-policy.js').NativeMergeObservation,localCd:import('@agent/contracts').LocalCdEvidence,now:number){
 atVersion(s,expected,now);const {lease,record}=owned(s,leaseId,agentId,now);
 requireState(record.phase==='INTEGRATING','Integration not reserved');
 const evidence=verifyNativeMergeCompletion(s,lease,task,policy,observed,localCd);
 return appendMultiEvent(s,'INTEGRATED',now,{integrationSha:evidence.candidateSha,records:replaceRecord(s,{...record,phase:'INTEGRATED'}),leases:s.leases.filter(l=>l.leaseId!==leaseId),integrations:[...s.integrations,{...evidence,integratedAt:now}]},lease);
}
