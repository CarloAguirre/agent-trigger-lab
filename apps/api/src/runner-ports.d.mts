import type {ProjectDetail,Integrations,RunnerState,RunnerActionResponse,RunnerSessionInfo,RunnerSessionPhase,ResolveHumanRequest,ReviewDependenciesRequest} from '@agent/contracts';
import type {PlannerStore} from './planner.mjs';
import type {ProjectStore} from './project-workspace.mjs';
import type {IntegrationStore} from './integrations.mjs';

export interface RunnerOptions {
 planner:PlannerStore;
 projects:ProjectStore;
 integrations:IntegrationStore;
 gh?:(args:string[])=>unknown|Promise<unknown>;
 bridge?:(data:Record<string,unknown>)=>Promise<unknown>;
 interval?:number;
 now?:()=>number;
 ttl?:number;
 sequence?:boolean;
}
export interface RunnerEngine {
 get(id:string):RunnerState|null;
 start(project:ProjectDetail,config:Integrations):Promise<RunnerActionResponse>;
 resume(project:ProjectDetail,config:Integrations):Promise<RunnerActionResponse>;
 stopConfirmed(id:string):Promise<RunnerState|null>;
 getTicket(id:string):string|undefined;
 getSession(id:string):Promise<`${RunnerSessionPhase}`|RunnerSessionInfo>;
 close():void;
}
export interface GeneralRunnerEngine extends RunnerEngine {
 repair(project:ProjectDetail,config:Integrations):Promise<RunnerActionResponse>;
 resolveHuman(project:ProjectDetail,config:Integrations,data:ResolveHumanRequest):Promise<RunnerState>;
}
export interface LegacyRunnerEngine extends RunnerEngine {
 reviewDependencies(project:ProjectDetail,config:Integrations,data:ReviewDependenciesRequest):RunnerState;
}
