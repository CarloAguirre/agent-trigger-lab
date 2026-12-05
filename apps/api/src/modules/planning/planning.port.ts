import type {ProjectDetail,Integrations,PlannerState,PlanProposal,ScopedPlanProposal,PlanReview,PlanningChannelResponse} from '@agent/contracts';

export const PLANNING_PORT=Symbol('PLANNING_PORT');
export interface PlanningPort {
 project(id:string):Promise<ProjectDetail>;
 config(id:string):Promise<Integrations>;
 get(id:string):Promise<PlannerState|null>;
 prepare(project:ProjectDetail,config:Integrations):Promise<PlannerState>;
 propose(project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal):Promise<PlannerState>;
 approve(project:ProjectDetail,config:Integrations,data:PlanReview):Promise<PlannerState>;
 dispatch(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>;
 sync(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>;
 cancel(project:ProjectDetail):Promise<PlanningChannelResponse>;
}
