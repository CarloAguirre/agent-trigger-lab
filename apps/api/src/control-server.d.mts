import type {IncomingMessage,Server,ServerResponse} from 'node:http';
import type {ProjectStore} from './modules/projects/domain/project-snapshot.js';
import type {IntegrationStore} from './modules/integrations/services/integration-operations.js';
import type {LocalControlOptions} from './config/runtime-options.js';
import type {PlannerStore} from './modules/planning/services/planner-state.js';
import type {PlanningChannel} from './modules/planning/services/planning-channel.js';
import type {LegacyRunnerEngine,GeneralRunnerEngine} from './modules/orchestration/ports/runner-ports.js';
export interface ControlOptions extends LocalControlOptions {
 projectStore?:ProjectStore;
 integrationStore?:IntegrationStore;
 plannerStore?:PlannerStore;
 planningChannel?:PlanningChannel;
 legacyRunner?:LegacyRunnerEngine;
 generalRunner?:GeneralRunnerEngine;
 compatibilityOnly?:boolean;
 projectRoutes?:(req:IncomingMessage,res:ServerResponse)=>boolean;
}
export function createControl(options?:ControlOptions):{server:Server;token:string;origin:string};

export function createControlHandler(options?:ControlOptions):{handle:(req:IncomingMessage,res:ServerResponse)=>Promise<unknown>;close:()=>Promise<void>;token:string;origin:string};
