import {BadRequestException,ConflictException,Inject,Injectable} from '@nestjs/common';
import type {ProjectImportRequest,ProjectDetail,ProjectSummary} from '@agent/contracts';
import {PROJECT_STORE,type ProjectStorePort} from './project-store.port.js';

@Injectable()
export class ProjectsService {
 private importing=false;
 constructor(@Inject(PROJECT_STORE) private readonly store:ProjectStorePort){}
 async list():Promise<{projects:ProjectSummary[]}> {
  try{return {projects:await this.store.list()};}
  catch{throw new BadRequestException({error:'Invalid request or local state unavailable'});}
 }
 async get(id:string):Promise<ProjectDetail> {
  try{return await this.store.get(id);}
  catch{throw new BadRequestException({error:'Invalid request or local state unavailable'});}
 }
 async importWorkbook(data:ProjectImportRequest):Promise<{project:ProjectSummary}> {
  if(this.importing)throw new ConflictException({error:'Ya hay una importación en curso'});
  this.importing=true;
  try{return {project:await this.store.importWorkbook(data)};}
  catch(error:unknown){
   const detail=error instanceof Error ? String(('stderr' in error && error.stderr)||error.message) : 'Solicitud inválida';
   throw new BadRequestException({error:'Importación rechazada: '+detail.slice(0,300)});
  }finally{this.importing=false;}
 }
}
