import type {IncomingMessage,Server,ServerResponse} from 'node:http';
import type {ProjectStore} from './project-workspace.mjs';
import type {IntegrationOptions,IntegrationStore} from './integrations.mjs';
import type {PlannerStore} from './planner.mjs';
import type {PlanningChannel,PlanningBridge} from './planning-channel.mjs';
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
 projectRoutes?:(req:IncomingMessage,res:ServerResponse)=>boolean;
}
export function createControl(options?:ControlOptions):{server:Server;token:string;origin:string};
