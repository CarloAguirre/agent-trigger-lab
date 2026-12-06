import type {PlanReview} from '@agent/contracts';
import {api,submitPlannerProposal} from '../../../shared/services/http-client';
export const getPlanner=(id:string)=>api(`projects/${id}/planner`);
export const preparePlan=(id:string,data:Record<string,never>)=>api(`projects/${id}/planner/context`,data);
export const submitProposal=(id:string,data:unknown)=>submitPlannerProposal(`projects/${id}/planner/proposal`,data);
export const approvePlan=(id:string,data:PlanReview)=>api(`projects/${id}/planner/approve`,data);
export type ChannelAction='dispatch'|'sync'|'cancel';
export const callPlanningChannel=(id:string,action:ChannelAction)=>api(`projects/${id}/planning-channel/${action}`,{});
