import type {ProjectDetail,Integrations,PlanningContext,PlanningJob,PlanProposal,ScopedPlanProposal,PlanningChannelResponse} from '@agent/contracts';
import type {PlannerStore,AsyncPlannerStore} from './planner.mjs';
export type PlanningBridgeRequest=
 | {action:'start';context:PlanningContext}
 | {action:'status'|'cancel';projectId:string}
 | {action:'finish';projectId:string;contextHash:string};
export type PlanningBridge=(data:PlanningBridgeRequest)=>Promise<(PlanningJob&{proposal?:PlanProposal|ScopedPlanProposal})|null>;
export interface PlanningChannel {
 dispatch(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>;
 sync(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>;
 cancel(project:ProjectDetail):Promise<PlanningChannelResponse>;
}
export function createPlanningChannel(planner:PlannerStore|AsyncPlannerStore,bridge?:PlanningBridge,options?:{generic?:boolean}):PlanningChannel;

export const callBridge:PlanningBridge;
