import type {IncomingMessage,Server,ServerResponse} from 'node:http';
import type {ProjectStore} from './project-workspace.mjs';
import type {IntegrationOptions,IntegrationStore} from './integrations.mjs';
import type {PlannerStore} from './planner.mjs';
import type {PlanningChannel,PlanningBridge} from './planning-channel.mjs';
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
