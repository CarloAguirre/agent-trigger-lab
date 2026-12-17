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

/** Schema 2 durable execution state. Live tickets, timers and sessions are not persisted. */
export interface RunnerAuditEvent {phase:`${RunnerPhase}`;at:string}
export interface GeneralRepairEvidence {activityId:string;commit:string;runId:string;conclusion:'failure';at:string}
export interface GeneralCiHistory {activityId:string;wbs:string;title:string;base:string;commit:string;runId:string|null;conclusion:'success';scopeVerified:true;claudeLocal?:import('./claude-local.mjs').ClaudeLocalEvidence;repairOf?:GeneralRepairEvidence;localCd?:import('./local-cd.mjs').LocalCdEvidence}
export interface GeneralHumanHistory {activityId:string;wbs:string;title:string;conclusion:'human_accepted';evidence:string;at:string}
export type GeneralHistoryEntry=GeneralCiHistory|GeneralHumanHistory;
export interface GeneralBlockerResolution {activityId:string;index:number;text:string;evidence:string;at:string}
export interface GeneralNextActivity {id:string;wbs:string;title:string;mode:import('./planning.mjs').PlanMode;blockers:string[]}
export interface GeneralRunnerState extends RunnerState {
 schema:2;
 baseBranch:string;
 workflowId:number;
 workflowPath:string;
 history:GeneralHistoryEntry[];
 resolutions:GeneralBlockerResolution[];
 audit:RunnerAuditEvent[];
 lastCommit?:string;
 activityId?:string;
 wbs?:string;
 title?:string;
 paths?:string[];
 activityBase?:string;
 commit?:string|null;
 runId?:string|null;
 conclusion?:string|null;
 expiresAt?:number;
 next?:GeneralNextActivity|null;
 message?:string|null;
 reconcileOnly?:boolean;
 contextObservation?:unknown;
 repairBase?:string|null;
 repairEvidence?:GeneralRepairEvidence|null;
 repairAttempts?:GeneralRepairEvidence[];
 integrationPrRequired?:true;
 integrationPr?:import('./integration-pr.mjs').IntegrationPrEvidence;
 claudeLocalRequired?:true;
 postgresRequired?:true;
 parallelRequired?:true;
 maxAgents?:number;
 efficiency?:Exclude<import('./unified-launch.mjs').ClaudeEfficiency,'BALANCED'>;
 claudeLocal?:import('./claude-local.mjs').ClaudeLocalEvidence|null;
 localCdRequired?:true;
 localCd?:import('./local-cd.mjs').LocalCdEvidence|null;
}
export type GeneralSelectedTask=(import('./planning.mjs').PlannedActivity|import('./planning.mjs').ScopedPlannedActivity)&{wbs:string;title:string;description:string};
export type GeneralSelection=
 | {phase:'NEXT_READY';task:GeneralSelectedTask&{paths:string[]};message?:undefined}
 | {phase:'HUMAN_REQUIRED'|'BLOCKED';task?:GeneralSelectedTask;message:string}
 | {phase:'PROJECT_COMPLETED';task?:undefined;message?:undefined};

/** Historical schema-1 runner: no schema discriminator is serialized. */
export interface PilotCompletedActivity {activityId:string;commit?:string|null;runId?:string|null;conclusion?:string|null;contractVerified?:boolean;
 wbs:string;title:string;base:string;
}
export interface PilotRunnerState extends RunnerState {
 schema?:undefined;
 activityId:string;
 wbs:string;
 title:string;
 workflowId:number;
 audit:RunnerAuditEvent[];
 history?:PilotCompletedActivity[];
 activityBase?:string;
 commit?:string|null;
 runId?:string|null;
 conclusion?:string|null;
 expiresAt?:number;
 contractVerified?:boolean;
 next?:{id:string;wbs:string;title:string}|null;
 message?:string|null;
 resolvedBlockers?:import('../policies/taskflow-scope.mjs').PilotResolvedBlocker[];
 dependencyReview?:{proposalHash:string;selections:import('../policies/taskflow-scope.mjs').PilotDependencyDecision[];reviewedAt:string};
}
