import type {ProjectDetail,Integrations,PlanningContext,PlanningJob,PlanProposal,ScopedPlanProposal,PlanningChannelResponse} from '@agent/contracts';
import type {PlannerStore,AsyncPlannerStore} from './planner-state.js';
import {validatePlan} from '../domain/plan-validation.js';
import {eligiblePilot} from '../../../../../../packages/contracts/src/pilot-targets.mjs';
import {projectEligible} from '../../../../../../packages/contracts/src/project-policy.mjs';
export {eligiblePilot};
export type PlanningBridgeRequest=
 | {action:'start';context:PlanningContext}
 | {action:'status'|'cancel';projectId:string}
 | {action:'finish';projectId:string;contextHash:string};
export type BridgeJob=PlanningJob&{proposal?:PlanProposal|ScopedPlanProposal};
export type PlanningBridge=(data:PlanningBridgeRequest)=>Promise<BridgeJob|null>;
export interface PlanningChannel {
 dispatch(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>;
 sync(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>;
 cancel(project:ProjectDetail):Promise<PlanningChannelResponse>;
}
export const callBridge:PlanningBridge=async data=>{
 const r=await fetch('http://127.0.0.1:8788/planner-v67',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(5000)});
 if(!r.ok)throw Error('Canal MCP no disponible o solicitud rechazada. Comprueba los servicios; no reintentes a ciegas.');
 const response=await r.json() as {job:BridgeJob|null};
 return response.job;
};
export function createPlanningChannel(planner:PlannerStore|AsyncPlannerStore,bridge:PlanningBridge=callBridge,{generic=false}: {generic?:boolean}={}):PlanningChannel{
 const eligible=generic?projectEligible:eligiblePilot;
 function publicJob(job:BridgeJob|null):PlanningJob|null{if(!job)return null;const {proposal,...safe}=job;return safe}
 async function dispatch(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>{
  if(!eligible(project,config.github))throw Error('Completa las integraciones y verifica que el proyecto tenga hasta 100 actividades.');
  const existing=await bridge({action:'status',projectId:project.id});
  if(existing&&['WAITING_CHAT','CLAIMED','RECEIVED'].includes(existing.phase))throw Error('Ya existe una solicitud activa.');
  if((await planner.get(project.id))?.plan)throw Error('Ya existe una propuesta; no se reemplaza automáticamente.');
  const state=await planner.prepare(project,config);
  return {job:await bridge({action:'start',context:state.context}),planner:state};
 }
 async function sync(project:ProjectDetail,config:Integrations):Promise<PlanningChannelResponse>{
  const job=await bridge({action:'status',projectId:project.id});
  let state=await planner.get(project.id);
  if(job?.phase==='RECEIVED'){
   try{
    if(!eligible(project,config.github)||!state||state.context.contextHash!==job.contextHash)throw Error('El contexto cambió');
    const expected=validatePlan(state.context,job.proposal).proposalHash;
    if(!job.proposal)throw Error('Propuesta no coincide con el contexto o cobertura');
    if(state.phase==='CONTEXT_READY')state=await planner.propose(project,config,job.proposal);
    else if(state.phase!=='AWAITING_REVIEW'||state.plan?.proposalHash!==expected)throw Error('El plan cambió');
    const done=await bridge({action:'finish',projectId:project.id,contextHash:job.contextHash});
    return {job:publicJob(done),planner:state};
   }catch(e){await bridge({action:'cancel',projectId:project.id});throw Error('No se registró o confirmó la propuesta: '+(e instanceof Error?e.message:String(e)))}
  }
  return {job:publicJob(job),planner:state};
 }
 async function cancel(project:ProjectDetail):Promise<PlanningChannelResponse>{
  return {job:publicJob(await bridge({action:'cancel',projectId:project.id})),planner:await planner.get(project.id)};
 }
 return {dispatch,sync,cancel};
}
