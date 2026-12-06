import type {IncomingMessage,Server,ServerResponse} from 'node:http';
import type {ProjectStore} from './modules/projects/domain/project-snapshot.js';
import type {IntegrationOptions,IntegrationStore} from './modules/integrations/services/integration-operations.js';
import type {PlannerStore} from './modules/planning/services/planner-state.js';
import type {PlanningChannel,PlanningBridge} from './modules/planning/services/planning-channel.js';
import type {LegacyRunnerEngine,GeneralRunnerEngine} from './modules/orchestration/ports/runner-ports.js';
export interface ControlOptions {
 token?:string;
 port?:number;
 webOrigin?:string|null;
 stateRoot?:string;
 projectStore?:ProjectStore;
 integrationOptions?:IntegrationOptions;
 integrationStore?:IntegrationStore;
 plannerStore?:PlannerStore;
 planningChannel?:PlanningChannel;
 planningBridge?:PlanningBridge;
 legacyRunner?:LegacyRunnerEngine;
 generalRunner?:GeneralRunnerEngine;
 runnerOptions?:{bridge?:(data:Record<string,unknown>)=>Promise<unknown>;interval?:number};
 compatibilityOnly?:boolean;
 runner?:(args:string[])=>Promise<unknown>;
 projectRoutes?:(req:IncomingMessage,res:ServerResponse)=>boolean;
}
export function createControl(options?:ControlOptions):{server:Server;token:string;origin:string};

export function createControlHandler(options?:ControlOptions):{handle:(req:IncomingMessage,res:ServerResponse)=>Promise<unknown>;close:()=>Promise<void>;token:string;origin:string};
