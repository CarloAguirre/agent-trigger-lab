import {genericChanges,isSha,isRepository,validLocalCdEvidence,type LocalCdEvidence,type MultiExecutionSnapshot,type MultiLease,type ScopedPlannedActivity,type MultiIntegrationEvidence} from '@agent/contracts';
import {integrationBranch,activityBranch} from './execution-state.js';

export interface CommitObservation {
 sha:string;
 parents:readonly string[];
 files:unknown;
 filesComplete:boolean;
}
export interface PullRequestObservation {
 number:number;
 repository:string;
 state:'open'|'closed';
 draft:boolean;
 headBranch:string;
 headSha:string;
 baseBranch:string;
 baseSha:string;
 policy:'ALLOWED'|'REVIEW_REQUIRED'|'BLOCKED'|'UNKNOWN';
}
export interface CandidateObservation {
 repository:string;
 workflowId:number;
 integrationHead:string;
 activityBranchHead:string;
 pr:PullRequestObservation;
 activityCommit:CommitObservation;
 /** Merge candidate built from exactly current base and activity head. */
 candidate:CommitObservation;
 ci:{id:string;repository:string;workflowId:number;headSha:string;status:string;conclusion:string};
 localCd:LocalCdEvidence;
}
export interface IntegrationPolicy {repository:string;workflowId:number}
function requireEvidence(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message)}
/** Pure policy; the service must independently read these observations and
 * atomically fence the promotion. This function never invokes GitHub or merges.
 */
export function verifyIntegrationCandidate(s:MultiExecutionSnapshot,lease:MultiLease,task:ScopedPlannedActivity,policy:IntegrationPolicy,o:CandidateObservation){
 requireEvidence(s.phase==='RUNNING'&&s.leases.some(l=>l.leaseId===lease.leaseId&&l.activityId===lease.activityId&&l.agentId===lease.agentId&&l.attempt===lease.attempt&&l.baseSha===lease.baseSha&&l.branch===lease.branch&&l.expiresAt===lease.expiresAt),'Unknown active lease');
 requireEvidence(task.id===lease.activityId&&task.mode==='AGENT'&&task.blockers.length===0,'Activity not authorized');
 requireEvidence(isRepository(policy.repository)&&Number.isSafeInteger(policy.workflowId)&&policy.workflowId>0&&o.repository===policy.repository&&o.workflowId===policy.workflowId,'Repository or workflow mismatch');
 const {pr,activityCommit:a,candidate:c,ci,localCd}=o;
 requireEvidence(isSha(s.integrationSha)&&o.integrationHead===s.integrationSha&&pr.baseSha===s.integrationSha&&pr.baseBranch===integrationBranch(s.projectId),'Stale integration base');
 requireEvidence(lease.branch===activityBranch(s.projectId,lease.activityId,lease.attempt)&&pr.headBranch===lease.branch&&pr.repository===policy.repository&&pr.state==='open'&&!pr.draft&&pr.policy==='ALLOWED'&&Number.isSafeInteger(pr.number)&&pr.number>0,'PR policy or scope mismatch');
 requireEvidence(isSha(lease.baseSha)&&isSha(a.sha)&&a.sha!==lease.baseSha&&o.activityBranchHead===a.sha&&pr.headSha===a.sha&&a.parents.length===1&&a.parents[0]===lease.baseSha&&a.filesComplete&&genericChanges(task.paths,a.files),'Invalid activity commit or scope');
 requireEvidence(isSha(c.sha)&&c.sha!==a.sha&&c.sha!==s.integrationSha&&c.parents.length===2&&c.parents[0]===s.integrationSha&&c.parents[1]===a.sha&&c.filesComplete&&genericChanges(task.paths,c.files),'Invalid combined candidate or scope');
 requireEvidence(ci.repository===policy.repository&&ci.workflowId===policy.workflowId&&ci.headSha===c.sha&&ci.status==='completed'&&ci.conclusion==='success'&&/^\d+$/.test(ci.id),'Candidate CI not verified');
 requireEvidence(validLocalCdEvidence(localCd)&&localCd.status==='PASS'&&localCd.commit===c.sha&&localCd.runId===ci.id,'Candidate local CD not verified');
 return {activityId:lease.activityId,leaseId:lease.leaseId,attempt:lease.attempt,prNumber:pr.number,integrationBase:s.integrationSha,activityHead:a.sha,candidateSha:c.sha,ciRunId:ci.id,localCd:structuredClone(localCd)} satisfies Omit<MultiIntegrationEvidence,'integratedAt'>;
}
