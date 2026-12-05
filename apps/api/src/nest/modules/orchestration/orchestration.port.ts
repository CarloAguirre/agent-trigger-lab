import type {ProjectDetail,Integrations,PlannerState} from '@agent/contracts';
import type {GeneralRunnerEngine,LegacyRunnerEngine} from '../../../runner-ports.mjs';
export const ORCHESTRATION_PORT=Symbol('ORCHESTRATION_PORT');
export interface OrchestrationPort {
 project(id:string):Promise<ProjectDetail>;
 config(id:string):Promise<Integrations>;
 plan(id:string):Promise<PlannerState|null>;
 general:GeneralRunnerEngine;
 legacy:LegacyRunnerEngine;
}
