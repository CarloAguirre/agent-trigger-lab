import {allLeasesLive} from './timing.js';
import {isSha,validLocalCdEvidence,type MultiExecutionSnapshot,type MultiRemoteIntent,type MultiRemoteResult,type MultiRemoteKind,type MultiRemoteEvent} from '@agent/contracts';
import {integrationBranch,activityBranch,appendMultiEvent} from './execution-state.js';
import {candidateBranch} from './candidate-branch.js';
const kinds:MultiRemoteKind[]=['INTEGRATION_REF','ACTIVITY_REF','PR_OPEN','CANDIDATE','PROMOTION','NATIVE_MERGE'];
function check(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message)}
const exact=(v:object,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const positive=(n:unknown)=>Number.isSafeInteger(n)&&Number(n)>0;
const uuid=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
export function remoteKey(kind:MultiRemoteKind,identity:string){return kind+':'+identity}
export function pendingRemoteOperations(s:MultiExecutionSnapshot){
 const confirmed=new Set(s.remoteJournal.filter(e=>e.state==='CONFIRMED').map(e=>e.key));
 return s.remoteJournal.filter((e):e is Extract<MultiRemoteEvent,{state:'INTENT'}>=>e.state==='INTENT'&&!confirmed.has(e.operation.key));
}
function validateIntentShape(o:MultiRemoteIntent,projectId:string,executionId:string){
 const common=['kind','key','branch','baseSha'];
 const lease=['leaseId','activityId'];
 const extras:Record<MultiRemoteKind,string[]>={INTEGRATION_REF:[],ACTIVITY_REF:lease,PR_OPEN:[...lease,'headSha'],CANDIDATE:[...lease,'headSha','prNumber'],PROMOTION:[...lease,'headSha','prNumber','candidateSha','ciRunId','localCd'],NATIVE_MERGE:[...lease,'headSha','prNumber','candidateSha','candidateTreeSha','ciRunId','localCd']};
 check(kinds.includes(o.kind)&&exact(o,[...common,...extras[o.kind]])&&isSha(o.baseSha),'Invalid remote operation');
 if(o.kind==='INTEGRATION_REF')check(o.key===remoteKey(o.kind,executionId)&&o.branch===integrationBranch(projectId),'Invalid integration intent');
 else{
  check(uuid(o.leaseId)&&typeof o.activityId==='string'&&o.activityId.length>0&&o.key===remoteKey(o.kind,o.leaseId!),'Invalid lease intent');
  if(o.kind==='ACTIVITY_REF'||o.kind==='PR_OPEN')check(o.branch.startsWith('experiment/activity-'+projectId+'/')&&/^[a-f0-9]{64}\/[1-9][0-9]*$/.test(o.branch.slice(('experiment/activity-'+projectId+'/').length)),'Invalid activity ref intent');
  else check(o.branch.startsWith('experiment/candidate-'+projectId+'/')&&/^[a-f0-9]{64}$/.test(o.branch.slice(('experiment/candidate-'+projectId+'/').length)),'Invalid candidate ref intent');
  if(o.kind!=='ACTIVITY_REF')check(isSha(o.headSha)&&o.headSha!==o.baseSha,'Invalid activity head');
  if(o.kind==='CANDIDATE'||o.kind==='PROMOTION'||o.kind==='NATIVE_MERGE')check(positive(o.prNumber),'Invalid PR identity');
  if(o.kind==='PROMOTION'||o.kind==='NATIVE_MERGE')check(isSha(o.candidateSha)&&o.candidateSha!==o.baseSha&&o.candidateSha!==o.headSha&&typeof o.ciRunId==='string'&&/^[0-9]+$/.test(o.ciRunId)&&validLocalCdEvidence(o.localCd)&&o.localCd.status==='PASS'&&o.localCd.commit===o.candidateSha&&o.localCd.runId===o.ciRunId,'Invalid promotion evidence');
  if(o.kind==='NATIVE_MERGE')check(isSha(o.candidateTreeSha),'Invalid candidate tree');
 }
}
function validateResult(o:MultiRemoteIntent,r:MultiRemoteResult){
 const keys=o.kind==='PR_OPEN'?['sha','headSha','prNumber']:['sha'];
 check(exact(r,keys)&&isSha(r.sha),'Invalid remote result');
 if(o.kind==='INTEGRATION_REF'||o.kind==='ACTIVITY_REF')check(r.sha===o.baseSha,'Ref result mismatch');
 if(o.kind==='PR_OPEN')check(r.sha===o.baseSha&&r.headSha===o.headSha&&positive(r.prNumber),'PR result mismatch');
 if(o.kind==='CANDIDATE')check(r.sha!==o.baseSha&&r.sha!==o.headSha,'Candidate result mismatch');
 if(o.kind==='PROMOTION')check(r.sha===o.candidateSha,'Promotion result mismatch');
 if(o.kind==='NATIVE_MERGE')check(r.sha!==o.baseSha&&r.sha!==o.headSha,'Native merge result mismatch');
}
export function validateRemoteJournal(s:MultiExecutionSnapshot){
 check(Array.isArray(s.remoteJournal),'Missing remote journal');
 const intents=new Map<string,MultiRemoteIntent>(),confirmed=new Set<string>();let last=0;
 for(const e of s.remoteJournal){
  check(Number.isSafeInteger(e.version)&&e.version>last&&e.version<=s.version&&Number.isSafeInteger(e.at)&&e.at===s.audit[e.version-1]?.at,'Invalid remote event sequence');last=e.version;
  if(e.state==='INTENT'){
   check(exact(e,['version','at','state','operation'])&&s.audit[e.version-1]?.action==='REMOTE_INTENT','Invalid remote intent event');
   validateIntentShape(e.operation,s.projectId,s.executionId);
   check(!intents.has(e.operation.key),'Duplicate remote intent');intents.set(e.operation.key,e.operation);
  }else{
   check(e.state==='CONFIRMED'&&exact(e,['version','at','state','key','result'])&&s.audit[e.version-1]?.action==='REMOTE_CONFIRMED','Invalid remote result event');
   const o=intents.get(e.key);check(o&&!confirmed.has(e.key),'Unknown or repeated remote result');
   validateResult(o,e.result);confirmed.add(e.key);
  }
 }
 check(s.audit.filter(e=>e.action==='REMOTE_INTENT'||e.action==='REMOTE_CONFIRMED').length===s.remoteJournal.length,'Missing remote event');
}
function requireRunning(s:MultiExecutionSnapshot,now:number){
 check(s.phase==='RUNNING'&&Number.isSafeInteger(now)&&now>=(s.audit.at(-1)?.at??0)&&allLeasesLive(s,now),'Remote execution fenced');
}
export function beginRemote(s:MultiExecutionSnapshot,o:MultiRemoteIntent,now:number){
 requireRunning(s,now);validateIntentShape(o,s.projectId,s.executionId);
 check(!s.remoteJournal.some(e=>e.state==='INTENT'&&e.operation.key===o.key)&&!pendingRemoteOperations(s).length,'Remote operation already issued or unresolved');
 if(o.kind==='INTEGRATION_REF')check(s.version===0&&s.integrationSha===o.baseSha,'Invalid initial ref');
 else{
  const l=s.leases.find(l=>l.leaseId===o.leaseId),r=s.records.find(r=>r.activityId===o.activityId);
  check(l&&r&&l.activityId===o.activityId&&r.agentId===l.agentId,'Unknown remote lease');
  const phase:Record<string,string>={ACTIVITY_REF:'RESERVED',PR_OPEN:'DEVELOPING',CANDIDATE:'INTEGRATING',PROMOTION:'INTEGRATING',NATIVE_MERGE:'INTEGRATING'};
  check(r.phase===phase[o.kind]&&o.baseSha===(o.kind==='ACTIVITY_REF'?l.baseSha:s.integrationSha),'Remote phase or base mismatch');
  if(o.kind==='ACTIVITY_REF'||o.kind==='PR_OPEN')check(o.branch===activityBranch(s.projectId,l.activityId,l.attempt),'Wrong activity ref');
  else check(o.branch===candidateBranch(s.projectId,l,o.baseSha,o.headSha!),'Wrong candidate ref');
  if(o.kind!=='ACTIVITY_REF'){
   const predecessor=o.kind==='PR_OPEN'?'ACTIVITY_REF':o.kind==='CANDIDATE'?'PR_OPEN':'CANDIDATE';
   const prevKey=remoteKey(predecessor,l.leaseId);
   const result=s.remoteJournal.find(e=>e.state==='CONFIRMED'&&e.key===prevKey);
   check(result?.state==='CONFIRMED','Previous remote operation not confirmed');
   if(o.kind==='CANDIDATE')check(result.result.prNumber===o.prNumber&&result.result.headSha===o.headSha,'PR identity changed');
   if(o.kind==='PROMOTION'||o.kind==='NATIVE_MERGE'){
    check(result.result.sha===o.candidateSha,'Candidate identity changed');
    const other=remoteKey(o.kind==='PROMOTION'?'NATIVE_MERGE':'PROMOTION',l.leaseId);
    check(!s.remoteJournal.some(e=>e.state==='INTENT'&&e.operation.key===other),'Promotion already issued');
    const prior=s.remoteJournal.find(e=>e.state==='INTENT'&&e.operation.key===prevKey);
    check(prior?.state==='INTENT'&&prior.operation.prNumber===o.prNumber&&prior.operation.headSha===o.headSha&&prior.operation.baseSha===o.baseSha,'Candidate scope changed');
   }
  }
 }
 const e:MultiRemoteEvent={version:s.version+1,at:now,state:'INTENT',operation:structuredClone(o)};
 return appendMultiEvent(s,'REMOTE_INTENT',now,{remoteJournal:[...s.remoteJournal,e]},undefined,o.activityId);
}
export function confirmRemote(s:MultiExecutionSnapshot,key:string,result:MultiRemoteResult,now:number){
 requireRunning(s,now);
 const e=pendingRemoteOperations(s).find(e=>e.operation.key===key);check(e,'Remote intent unavailable');
 validateResult(e.operation,result);
 const entry:MultiRemoteEvent={version:s.version+1,at:now,state:'CONFIRMED',key,result:structuredClone(result)};
 return appendMultiEvent(s,'REMOTE_CONFIRMED',now,{remoteJournal:[...s.remoteJournal,entry]},undefined,e.operation.activityId);
}

/** The integration ref may have advanced, but the verified pointer has not. */
export function quarantinedNativeMerge(s:MultiExecutionSnapshot){
 const integrated=new Set(s.integrations.map(e=>e.leaseId));
 const pending=s.remoteJournal.filter((e):e is Extract<MultiRemoteEvent,{state:'INTENT'}>=>e.state==='INTENT'&&e.operation.kind==='NATIVE_MERGE'&&!integrated.has(e.operation.leaseId!));
 check(pending.length<=1,'Multiple quarantined integrations');
 return pending[0]?.operation;
}
