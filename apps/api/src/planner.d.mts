import type {ProjectDetail,Integrations,PlanProposal,ScopedPlanProposal,PlanReview,PlanningContext,PlannerState,ValidatedPlan} from '@agent/contracts';
export interface PlannerStore {
 get(id:string):PlannerState|null;
 prepare(project:ProjectDetail,config:Integrations):Promise<PlannerState>;
 propose(project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal):PlannerState;
 approve(project:ProjectDetail,config:Integrations,data:PlanReview):PlannerState;
}
export const methodology:PlanningContext['methodology'];
export function validatePlan(context:PlanningContext,proposal:PlanProposal|ScopedPlanProposal):ValidatedPlan;
export function createPlanner(root:string,options?:{gh?:(args:string[])=>unknown|Promise<unknown>;generic?:boolean}):PlannerStore;

export type PlannerOptions={gh?:(args:string[])=>unknown|Promise<unknown>;generic?:boolean};
export function preparePlannerState(project:ProjectDetail,config:Integrations,options?:PlannerOptions):Promise<PlannerState>;
export function proposePlannerState(state:PlannerState|null,project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal):PlannerState;
export function approvePlannerState(state:PlannerState|null,project:ProjectDetail,config:Integrations,data:PlanReview):PlannerState;
export interface AsyncPlannerStore {
 get(id:string):Promise<PlannerState|null>;
 prepare(project:ProjectDetail,config:Integrations):Promise<PlannerState>;
 propose(project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal):Promise<PlannerState>;
 approve(project:ProjectDetail,config:Integrations,data:PlanReview):Promise<PlannerState>;
}
