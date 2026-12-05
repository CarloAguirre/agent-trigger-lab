import {BadRequestException,ConflictException,Inject,Injectable} from '@nestjs/common';
import type {ProjectDetail,Integrations,PlannerResponse,PlanProposal,ScopedPlanProposal,PlanReview,PlanningChannelResponse} from '@agent/contracts';
import {PLANNING_PORT,type PlanningPort} from './planning.port.js';

@Injectable()
export class PlanningService {
 private readonly active=new Set<string>();
 constructor(@Inject(PLANNING_PORT) private readonly port:PlanningPort){}

 private async load(id:string):Promise<{project:ProjectDetail;config:Integrations}>{
  try{return {project:await this.port.project(id),config:await this.port.config(id)};}
  catch{throw new BadRequestException({error:'Invalid request or local state unavailable'});}
 }
 async get(id:string):Promise<PlannerResponse> {
  await this.load(id);
  try{return {planner:await this.port.get(id)};}
  catch{throw new BadRequestException({error:'Invalid request or local state unavailable'});}
 }

 private async mutate<T>(id:string,run:(project:ProjectDetail,config:Integrations)=>T|Promise<T>):Promise<T>{
  if(this.active.has(id))throw new ConflictException({error:'Planificación en curso'});
  this.active.add(id);
  try{
   const {project,config}=await this.load(id);
   return await run(project,config);
  }catch(error:unknown){
   if(error instanceof BadRequestException)throw error;
   throw new BadRequestException({error:(error instanceof Error?error.message:'Solicitud inválida').slice(0,300)});
  }finally{this.active.delete(id);}
 }
 prepare(id:string):Promise<PlannerResponse>{return this.mutate(id,async(p,c)=>({planner:await this.port.prepare(p,c)}));}
 propose(id:string,data:PlanProposal|ScopedPlanProposal):Promise<PlannerResponse>{return this.mutate(id,async(p,c)=>({planner:await this.port.propose(p,c,data)}));}
 approve(id:string,data:PlanReview):Promise<PlannerResponse>{return this.mutate(id,async(p,c)=>({planner:await this.port.approve(p,c,data)}));}
 dispatch(id:string):Promise<PlanningChannelResponse>{return this.mutate(id,(p,c)=>this.port.dispatch(p,c));}
 sync(id:string):Promise<PlanningChannelResponse>{return this.mutate(id,(p,c)=>this.port.sync(p,c));}
 cancel(id:string):Promise<PlanningChannelResponse>{return this.mutate(id,p=>this.port.cancel(p));}
}
