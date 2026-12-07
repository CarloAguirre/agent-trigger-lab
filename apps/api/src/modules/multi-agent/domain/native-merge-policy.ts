import {isSha,validLocalCdEvidence,genericChanges,type MultiExecutionSnapshot,type MultiLease,type MultiRemoteIntent,type ScopedPlannedActivity,type LocalCdEvidence,type MultiIntegrationEvidence} from '@agent/contracts';
import {remoteKey} from './remote-journal.js';
export interface NativeMergeObservation {
 sha:string;
 treeSha:string;
 parents:string[];
 files:unknown;
 filesComplete:boolean;
 prNumber:number;
 prMerged:boolean;
 integrationHead:string;
 repository:string;
 ci:{id:string;workflowId:number;headSha:string;status:string;conclusion:string};
}
function check(v:unknown,m:string):asserts v{if(!v)throw Error(m)}
/** A native merge can change commit identity, never the approved tree.
 * The experimental branch remains quarantined until fresh evidence passes. */
export function verifyNativeMergeCompletion(s:MultiExecutionSnapshot,l:MultiLease,task:ScopedPlannedActivity,policy:{repository:string;workflowId:number},o:NativeMergeObservation,cd:LocalCdEvidence):Omit<MultiIntegrationEvidence,'integratedAt'>{
 const key=remoteKey('NATIVE_MERGE',l.leaseId);
 const intent=s.remoteJournal.find(e=>e.state==='INTENT'&&e.operation.key===key),confirmed=s.remoteJournal.find(e=>e.state==='CONFIRMED'&&e.key===key);
 check(intent?.state==='INTENT'&&confirmed?.state==='CONFIRMED','Native merge not durably confirmed');
 const a:MultiRemoteIntent=intent.operation;
 check(s.phase==='RUNNING'&&s.leases.some(x=>x.leaseId===l.leaseId&&x.activityId===l.activityId&&x.agentId===l.agentId&&x.attempt===l.attempt)&&s.records.some(r=>r.activityId===l.activityId&&r.phase==='INTEGRATING')&&task.id===l.activityId&&task.mode==='AGENT'&&!task.blockers.length,'Native merge scope unavailable');
 check(a.activityId===task.id&&a.baseSha===s.integrationSha&&o.repository===policy.repository&&o.prNumber===a.prNumber&&o.prMerged===true&&isSha(o.sha)&&o.sha===confirmed.result.sha&&o.integrationHead===o.sha,'Merged PR or ref mismatch');
 check(isSha(o.treeSha)&&o.treeSha===a.candidateTreeSha&&o.parents.length===2&&o.parents[0]===a.baseSha&&o.parents[1]===a.headSha&&o.filesComplete&&genericChanges(task.paths,o.files),'Native merge tree, parents or scope mismatch');
 check(o.ci.workflowId===policy.workflowId&&o.ci.headSha===o.sha&&o.ci.status==='completed'&&o.ci.conclusion==='success'&&/^[0-9]+$/.test(o.ci.id)&&o.ci.id!==a.ciRunId,'Fresh merged CI not verified');
 check(validLocalCdEvidence(cd)&&cd.status==='PASS'&&cd.commit===o.sha&&cd.runId===o.ci.id&&cd.jobId!==a.localCd?.jobId,'Fresh merged CD not verified');
 return {activityId:l.activityId,leaseId:l.leaseId,attempt:l.attempt,prNumber:o.prNumber,integrationBase:a.baseSha,activityHead:a.headSha!,candidateSha:o.sha,ciRunId:o.ci.id,localCd:structuredClone(cd),nativeMerge:{preCandidateSha:a.candidateSha!,treeSha:o.treeSha}};
}
