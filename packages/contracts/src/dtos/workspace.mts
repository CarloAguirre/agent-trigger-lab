import type {PlanMode,PlannedActivity} from './planning.mjs';
export type WorkspaceActivityPhase='VERIFIED'|'ACCEPTED'|'PENDING'|'HUMAN_REQUIRED'|'PREPARING'|'WAITING_COMMIT'|'WAITING_CI'|'CI_FAILED'|'BLOCKED'|'STOPPED'|'EXPIRED'|'INTERRUPTED';
export interface WorkspaceActivity {id:string;wbs:string;title:string;mode:PlanMode;phase:WorkspaceActivityPhase;commit:string|null;runId:string|null;localCd?:'PENDING'|'PASS'|'FAIL'|'UNAVAILABLE'}
export interface WorkspaceView {schema:1;projectId:string;proposalHash:string;name:string;repository:string;branch:string;phase:string;activities:WorkspaceActivity[];updatedAt:number}
export type WorkspacePlanDetail=Omit<PlannedActivity,'id'>&{paths:string[]};
export interface WorkspaceDetail {id:string;wbs:string;title:string;role:string;team:string;hours:number|null;roleHours:number|null;row:number|null;source:string;description:string;sequence:number;plan:WorkspacePlanDetail}
export interface WorkspaceDetails {schema:1;projectId:string;proposalHash:string;repository:string;activities:WorkspaceDetail[]}
