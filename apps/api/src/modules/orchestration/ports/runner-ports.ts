import type {ProjectDetail,Integrations,RunnerState,RunnerActionResponse,RunnerSessionInfo,RunnerSessionPhase,ResolveHumanRequest,ReviewDependenciesRequest} from '@agent/contracts';
import type {PlannerStore} from '../../planning/services/planner-state.js';
import type {ProjectStore} from '../../projects/domain/project-snapshot.js';
import type {IntegrationStore} from '../../integrations/services/integration-operations.js';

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
export interface GeneralRunnerEngine extends Omit<RunnerEngine,'get'|'getTicket'|'close'|'start'> {
 start(project:ProjectDetail,config:Integrations,profile?:import('@agent/contracts').ExecutionProfile):Promise<RunnerActionResponse>;
 get(id:string):Promise<RunnerState|null>;
 getTicket(id:string):Promise<string|undefined>;
 close():Promise<void>;
 repair(project:ProjectDetail,config:Integrations):Promise<RunnerActionResponse>;
 resolveHuman(project:ProjectDetail,config:Integrations,data:ResolveHumanRequest):Promise<RunnerState>;
}
export interface LegacyRunnerEngine extends Omit<RunnerEngine,'get'|'getTicket'|'close'> {
 get(id:string):Promise<RunnerState|null>;
 getTicket(id:string):Promise<string|undefined>;
 close():Promise<void>;
 reviewDependencies(project:ProjectDetail,config:Integrations,data:ReviewDependenciesRequest):Promise<RunnerState>;
}

export interface RunnerFence {version:number;revisionHash:string}
export interface AsyncRunnerStore {
 read(id:string):Promise<RunnerState|null>;
 write(previous:RunnerState|null,next:RunnerState,fence?:RunnerFence):Promise<RunnerState>;
}
export interface GeneralRunnerOptions extends Omit<RunnerOptions,'planner'|'projects'|'integrations'> {
 planner:{get(id:string):PlannerStateOrPromise};
 projects:{get(id:string):ProjectDetail|Promise<ProjectDetail>};
 integrations:{get(id:string):Integrations|Promise<Integrations>};
 storage?:AsyncRunnerStore;
 projectProfiles?:boolean;
 claudeDeadline?:(state:import('@agent/contracts').GeneralRunnerState)=>Promise<number>;
 integrationPr?:boolean;
 claudeLocal?:{check(scope:import('@agent/contracts').ClaudeLocalScope):Promise<import('@agent/contracts').ClaudeLocalEvidence|null>};
 localCd?:import('../../local-cd/local-cd.service.js').LocalCdGate;
 loadContext?:(id:string)=>Promise<{project:ProjectDetail;config:Integrations;plan:import('@agent/contracts').PlannerState|null;fence?:RunnerFence}>;
}
type PlannerStateOrPromise=import('@agent/contracts').PlannerState|null|Promise<import('@agent/contracts').PlannerState|null>;
