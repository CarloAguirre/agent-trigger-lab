import type { ExecutionMode, PlanningPhase } from '../enums/project.mjs';

export type PlanMode=`${ExecutionMode}`;
export interface PlannedActivity {id:string;mode:PlanMode;objective:string;dependencies:string[];acceptance:string[];validation:string;blockers:string[];principles:string[]}
export interface PlanProposal {contextHash:string;activities:PlannedActivity[]}
export interface PlanReview {proposalHash:string}
export type PlannerPhase=`${PlanningPhase}`;

export interface ScopedPlannedActivity extends PlannedActivity {paths:string[]}
export interface ScopedPlanProposal extends PlanProposal {activities:ScopedPlannedActivity[]}
export interface PlanningContext {
 schema:1|2;
 projectId:string;
 projectName:string;
 edtSha:string;
 repository:{name:string;branch:string;sha:string;workflow:import('./integrations.mjs').Workflow;paths:string[]};
 methodology:{repository:string;commit:string;principles:{id:string;path:string;rule:string}[];adaptation:string};
 activities:Pick<import('./projects.mjs').Activity,'id'|'wbs'|'row'|'title'|'role'|'scope'|'stage'|'description'>[];
 assumptions:import('./projects.mjs').ProjectDetail['assumptions'];
 stages:import('./projects.mjs').Stage[];
 contextHash:string;
}
export interface ValidatedPlan {activities:(PlannedActivity|ScopedPlannedActivity)[];order:string[];proposalHash:string}
export interface PlannerState {phase:PlannerPhase;context:PlanningContext;pstackRef:string;chatUrl?:string;createdAt:string;plan?:ValidatedPlan;reviewedAt?:string}
export interface PlannerResponse {planner:PlannerState|null}
export interface PlanningJob {projectId:string;phase:'WAITING_CHAT'|'CLAIMED'|'RECEIVED'|'REGISTERED'|'CANCELLED'|'EXPIRED'|'REJECTED';expiresAt:number;contextHash:string;ticket?:string}
export interface PlanningChannelResponse extends PlannerResponse {job:PlanningJob|null}
