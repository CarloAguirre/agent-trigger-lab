import type {ScopedPlannedActivity} from './planning.mjs';
/** v9 contracts are separate from historical single-activity execution. No live credentials. */
export type AgentProviderKind='chatgpt'|'claude'|'codex';
export interface AgentCapabilities {
 readRepository:boolean;
 writeRepository:boolean;
 scopedContext:boolean;
 automaticContinuation:boolean;
 heartbeat:boolean;
 stopDispatch:boolean;
}
export interface AgentSlot {
 id:string;
 provider:AgentProviderKind;
 state:'AVAILABLE'|'UNAVAILABLE';
 capabilities:AgentCapabilities;
}
export type MultiActivityPhase='PENDING'|'RESERVED'|'DEVELOPING'|'PR_OPEN'|'VERIFYING'|'INTEGRATING'|'RECONCILING'|'INTEGRATED'|'HUMAN_ACCEPTED'|'BLOCKED'|'CANCELLED';
export interface MultiActivityRecord {
 activityId:string;
 phase:MultiActivityPhase;
 agentId?:string;
 attempt?:number;
 baseSha?:string;
 branch?:string;
}
export interface MultiScheduleInput {
 activities:readonly ScopedPlannedActivity[];
 order:readonly string[];
 records:readonly MultiActivityRecord[];
 agents:readonly AgentSlot[];
 maxConcurrent:1|2;
}
export interface MultiAssignment {activityId:string;agentId:string;paths:string[]}
export type MultiWaitReason='DEPENDENCIES'|'HUMAN'|'BLOCKER'|'PATH_CONFLICT'|'CAPACITY'|'NO_AGENT'|'RECONCILIATION'|'CANCELLED';
export interface MultiWaiting {activityId:string;reason:MultiWaitReason;relatedIds:string[]}
export interface MultiScheduleResult {assignments:MultiAssignment[];waiting:MultiWaiting[];activeCount:number;completed:boolean}

/** Public lease identity is an audit correlation, not a bearer capability. */
export interface MultiLease {
 leaseId:string;
 activityId:string;
 agentId:string;
 attempt:number;
 baseSha:string;
 branch:string;
 expiresAt:number;
}
export interface MultiExecutionSnapshot {
 schema:3;
 projectId:string;
 executionId:string;
 proposalHash:string;
 integrationSha:string;
 phase:'RUNNING'|'STOPPED'|'RECONCILING'|'COMPLETED';
 version:number;
 maxConcurrent:1|2;
 records:MultiActivityRecord[];
 leases:MultiLease[];
 audit:MultiAuditEvent[];
 integrations:MultiIntegrationEvidence[];
 remoteJournal:MultiRemoteEvent[];
 humanEvidence:MultiHumanEvidence[];
}
export interface MultiAuditEvent {
 version:number;
 at:number;
 action:'RESERVE'|'CLAIM'|'PR_OPEN'|'VERIFYING'|'INTEGRATING'|'RECONCILE'|'INTEGRATED'|'CANCEL'|'STOP'|'HUMAN_ACCEPTED'|'RESUME'|'REMOTE_INTENT'|'REMOTE_CONFIRMED'|'PROJECT_COMPLETED';
 activityId?:string;
 leaseId?:string;
 /** Supervisor validation window; never extends the model's original grant. */
 verificationDeadline?:number;
}

/** Evidence collected by ACC adapters, not supplied by agents. */
export interface MultiIntegrationEvidence {
 activityId:string;
 leaseId:string;
 attempt:number;
 prNumber:number;
 integrationBase:string;
 activityHead:string;
 candidateSha:string;
 ciRunId:string;
 localCd:import('./local-cd.mjs').LocalCdEvidence;
 integratedAt:number;
 /** Native merge was quarantined and independently verified after GitHub merged the PR. */
 nativeMerge?:{preCandidateSha:string;treeSha:string};
}

export interface MultiAgentBinding {
 projectId:string;
 executionId:string;
 proposalHash:string;
 repository:string;
 agentId:string;
 provider:AgentProviderKind;
}
export interface MultiAuthorizedActivity extends MultiAgentBinding {
 lease:MultiLease;
 activity:ScopedPlannedActivity;
}

/** Append-only remote-operation journal. No secrets, raw API responses or commands. */
export type MultiRemoteKind='INTEGRATION_REF'|'ACTIVITY_REF'|'PR_OPEN'|'CANDIDATE'|'PROMOTION'|'NATIVE_MERGE';
export interface MultiRemoteIntent {
 kind:MultiRemoteKind;
 key:string;
 leaseId?:string;
 activityId?:string;
 branch:string;
 baseSha:string;
 headSha?:string;
 prNumber?:number;
 candidateSha?:string;
 candidateTreeSha?:string;
 ciRunId?:string;
 localCd?:import('./local-cd.mjs').LocalCdEvidence;
}
export interface MultiRemoteResult {
 sha:string;
 headSha?:string;
 prNumber?:number;
}
export type MultiRemoteEvent=
 | {version:number;at:number;state:'INTENT';operation:MultiRemoteIntent}
 | {version:number;at:number;state:'CONFIRMED';key:string;result:MultiRemoteResult};

export interface MultiHumanEvidence {activityId:string;evidence:string;at:number}

/** Diagnostic evidence only. Never a provider authorization or GitHub permission. */
export interface HostProbeStatus {
 probeId:string;
 provider:'chatgpt'|'claude';
 phase:'ISSUED'|'BOUND'|'CHALLENGED'|'ECHOED'|'EXPIRED';
 expiresAt:number;
 boundAt:number|null;
 challengeAt:number|null;
 echoAt:number|null;
}
export interface HostProbeLaunch {probeId:string;provider:'chatgpt'|'claude';expiresAt:number;prompt:string}
