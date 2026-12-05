import type {IncomingMessage,Server,ServerResponse} from 'node:http';
import type {ProjectStore} from './project-workspace.mjs';
import type {IntegrationOptions,IntegrationStore} from './integrations.mjs';
export interface ControlOptions {
 token?:string;
 port?:number;
 webOrigin?:string|null;
 stateRoot?:string;
 projectStore?:ProjectStore;
 integrationOptions?:IntegrationOptions;
 integrationStore?:IntegrationStore;
 projectRoutes?:(req:IncomingMessage,res:ServerResponse)=>boolean;
}
export function createControl(options?:ControlOptions):{server:Server;token:string;origin:string};
