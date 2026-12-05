import type { ExecutionMode, PlanningPhase } from '../enums/project.mjs';

export type PlanMode=`${ExecutionMode}`;
export interface PlannedActivity {id:string;mode:PlanMode;objective:string;dependencies:string[];acceptance:string[];validation:string;blockers:string[];principles:string[]}
export interface PlanProposal {contextHash:string;activities:PlannedActivity[]}
export interface PlanReview {proposalHash:string}
export type PlannerPhase=`${PlanningPhase}`;
