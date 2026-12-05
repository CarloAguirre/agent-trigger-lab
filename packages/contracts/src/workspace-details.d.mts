import type {ProjectDetail,ValidatedPlan,RunnerState} from '@agent/contracts';
export const MAX_WORKSPACE_DETAILS_BYTES:number;
export function workspaceDetails(project:ProjectDetail,plan:ValidatedPlan,state:RunnerState):Record<string,unknown>;
export function validWorkspaceDetails(value:unknown):boolean;
