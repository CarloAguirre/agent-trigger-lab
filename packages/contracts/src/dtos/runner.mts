import type {RunnerPhase,RunnerSessionPhase} from '../enums/runner.mjs';
export interface ResolveHumanRequest {proposalHash:string;activityId:string;evidence:string}
export interface DependencyReviewSelection {activityId:string;index:number;text:string}
export interface ReviewDependenciesRequest {proposalHash:string;selections:DependencyReviewSelection[]}
// Transitional read model: existing engines retain their additional schema-specific fields.
export interface RunnerState {
 projectId:string;
 phase:`${RunnerPhase}`;
 proposalHash:string;
 executionId:string;
 schema?:2;
 repository:string;
 branch:string;
 base:string;
 [key:string]:unknown;
}
export interface RunnerSessionInfo {
 phase:`${RunnerSessionPhase}`;
 authorizationPending?:boolean;
 busy?:boolean;
 [key:string]:unknown;
}
export interface RunnerActionResponse {runner:RunnerState|null;ticket?:string}
export interface RunnerStatusResponse extends RunnerActionResponse {session:`${RunnerSessionPhase}`;sessionInfo?:RunnerSessionInfo}
