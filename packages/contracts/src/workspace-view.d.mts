import type {ProjectDetail,ValidatedPlan,RunnerState} from '@agent/contracts';
export function workspaceView(project:ProjectDetail,plan:ValidatedPlan,state:RunnerState,now?:number):Record<string,unknown>;
export function validWorkspaceView(value:unknown):boolean;
