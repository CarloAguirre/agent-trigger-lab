import type {ProjectDetail,Integrations,PlannerState,PlanProposal,ScopedPlanProposal,PlanReview,PlanningChannelResponse} from '@agent/contracts';

export const PLANNING_PORT=Symbol('PLANNING_PORT');
export interface PlanningPort {
 project(id:string):ProjectDetail;
 config(id:string):Integrations;
 get(id:string):PlannerState|null;
 prepare(project:ProjectDetail,config:Integrations):Promise<PlannerState>;
 propose(project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal):PlannerState;
 approve(project:ProjectDetail,config:Integrations,data:PlanReview):PlannerState;
 dispatch(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>;
 sync(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>;
 cancel(project:ProjectDetail):Promise<PlanningChannelResponse>;
}
