import {BadRequestException,NotFoundException,Inject,Injectable} from '@nestjs/common';
import type {RunnerActionResponse,RunnerStatusResponse,ResolveHumanRequest,ReviewDependenciesRequest} from '@agent/contracts';
import {readVisualEvidenceImage} from './services/visual-evidence.service.js';
import {ORCHESTRATION_PORT,type OrchestrationPort} from './orchestration.port.js';

@Injectable()
export class OrchestrationService {
 constructor(@Inject(ORCHESTRATION_PORT) private readonly port:OrchestrationPort){}

 private async load(id:string){
  try{
   const project=await this.port.project(id);
   const {general,legacy}=this.port;
   // Preserve the existing engine selection and historical records.
   const engine=(await general.get(id))||(!(await legacy.get(id))&&(await this.port.plan(id))?.context?.schema===2)?general:legacy;
   return {project,engine};
  }catch{throw new BadRequestException({error:'Invalid request or local state unavailable'});}
 }

 async get(id:string):Promise<RunnerStatusResponse>{
  const {engine}=await this.load(id);
  try{
   const session=await engine.getSession(id);
   const phase=typeof session==='string'?session:session.phase;
   const ticket=engine===this.port.general
    ? (phase==='NONE'&&typeof session==='object'&&session.authorizationPending===true?await engine.getTicket(id):undefined)
    : (phase==='NONE'?await engine.getTicket(id):undefined);
   return {runner:await engine.get(id),ticket,session:phase,sessionInfo:typeof session==='object'?session:undefined};
  }catch{throw new BadRequestException({error:'Invalid request or local state unavailable'});}
 }

 async visualImage(id:string,artifact:string,scenario:string,width:string,kind:string){
  const {engine}=await this.load(id);
  const result=await readVisualEvidenceImage(await engine.get(id),id,artifact,scenario,width,kind);
  if(!result)throw new NotFoundException({error:'Captura visual no disponible'});
  return result;
 }

 private async action(id:string,action:'start'|'resume'|'stop'|'repair'|'resolve-human'|'review-dependencies',data?:ResolveHumanRequest|ReviewDependenciesRequest):Promise<RunnerActionResponse>{
  if(this.port.previewOnly&&action!=='stop')throw new BadRequestException({error:'Modo v8.1: ejecución histórica deshabilitada durante la vista previa.'});
  const {project,engine}=await this.load(id);
  try{
   // Do not introduce another lock: engines own concurrency and Stop must
   // remain able to interrupt an in-flight operation.
   if(action==='start')return await engine.start(project,await this.port.config(id));
   if(action==='resume')return await engine.resume(project,await this.port.config(id));
   if(action==='stop')return {runner:await engine.stopConfirmed(id)};
   if(action==='repair'&&engine===this.port.general)return await this.port.general.repair(project,await this.port.config(id));
   if(action==='resolve-human'&&engine===this.port.general&&data&&'evidence' in data)return {runner:await this.port.general.resolveHuman(project,await this.port.config(id),data)};
   if(action==='review-dependencies'&&engine===this.port.legacy&&data&&'selections' in data)return {runner:await this.port.legacy.reviewDependencies(project,await this.port.config(id),data)};
   throw Error('Operación inválida');
  }catch(error:unknown){
   const message=error instanceof Error
    ? ('code' in error&&error.code?'No se pudo iniciar GitHub CLI. Comprueba la rama antes de repetir.':error.message.slice(0,250))
    : 'Operación inválida';
   throw new BadRequestException({error:message});
  }
 }
 start(id:string){return this.action(id,'start');}
 resume(id:string){return this.action(id,'resume');}
 stop(id:string){return this.action(id,'stop');}
 repair(id:string){return this.action(id,'repair');}
 resolveHuman(id:string,data:ResolveHumanRequest){return this.action(id,'resolve-human',data);}
 reviewDependencies(id:string,data:ReviewDependenciesRequest){return this.action(id,'review-dependencies',data);}
}
