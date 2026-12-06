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
