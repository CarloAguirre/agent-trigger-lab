import type {PlanMode} from '@agent/contracts';
import type {DetailActivity,DetailPlan} from './components/ActivityDetailModal';
export type WorkspaceActivityPhase='VERIFIED'|'ACCEPTED'|'PENDING'|'HUMAN_REQUIRED'|'PREPARING'|'WAITING_COMMIT'|'WAITING_CI'|'CI_FAILED'|'BLOCKED'|'STOPPED'|'EXPIRED'|'INTERRUPTED';
export interface WorkspaceActivity {id:string;wbs:string;title:string;mode:PlanMode;phase:WorkspaceActivityPhase;commit:string|null;runId:string|null}
export interface WorkspaceView {schema:1;projectId:string;proposalHash:string;name:string;repository:string;branch:string;phase:string;activities:WorkspaceActivity[];updatedAt:number}
export interface WorkspaceDetail extends DetailActivity {sequence:number;plan:DetailPlan}
export interface WorkspaceDetails {schema:1;projectId:string;proposalHash:string;repository:string;activities:WorkspaceDetail[]}
