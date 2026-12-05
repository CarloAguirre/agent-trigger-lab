import {isDeepStrictEqual} from 'node:util';
import type {ProjectDetail,Integrations,PlannerState,PlanProposal,ScopedPlanProposal,PlanReview} from '@agent/contracts';
import {preparePlannerState,proposePlannerState,approvePlannerState,type AsyncPlannerStore,type PlannerOptions} from '../../../../../src/planner.mjs';
import {CurrentProjectStateRepository} from '../../projects/repositories/current-project-state.repository.js';

export class PostgresPlannerStore implements AsyncPlannerStore{
 constructor(private readonly current:CurrentProjectStateRepository,private readonly options:PlannerOptions={generic:true}){}
 async get(id:string){return (await this.current.get(id)).planner;}
 private async mutate(project:ProjectDetail,config:Integrations,fn:(state:PlannerState|null)=>PlannerState|Promise<PlannerState>){
  const current=await this.current.get(project.id);
  if(!isDeepStrictEqual(current.integrations,config))throw Error('Contexto obsoleto; genera otro');
  const next=await fn(current.planner);
  await this.current.updatePlan(project.id,current.version,next);
  return next;
 }
 prepare(project:ProjectDetail,config:Integrations){return this.mutate(project,config,()=>preparePlannerState(project,config,this.options));}
 propose(project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal){return this.mutate(project,config,s=>proposePlannerState(s,project,config,proposal));}
 approve(project:ProjectDetail,config:Integrations,data:PlanReview){return this.mutate(project,config,s=>approvePlannerState(s,project,config,data));}
}
