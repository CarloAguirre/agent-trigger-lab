import type {ProjectDetail,Integrations,PlannerState} from '@agent/contracts';
import type {GeneralRunnerEngine,LegacyRunnerEngine} from '../../../../runner-ports.mjs';
export const ORCHESTRATION_PORT=Symbol('ORCHESTRATION_PORT');
export interface OrchestrationPort {
 project(id:string):ProjectDetail;
 config(id:string):Integrations;
 plan(id:string):PlannerState|null;
 general:GeneralRunnerEngine;
 legacy:LegacyRunnerEngine;
}
