import {Injectable} from '@nestjs/common';
import type {ProjectDetail,ProjectSummary,ProjectImportRequest} from '@agent/contracts';
import {buildProjectSnapshot,summarize} from '../../../../../src/project-workspace.mjs';
import {readProjectWorkbook} from '../../../../../src/project-import.mjs';
import type {ProjectStorePort} from '../project-store.port.js';
import {ProjectSnapshotRepository} from './project-snapshot.repository.js';

// Operational adapter for the async ProjectsModule port. Not selected by
// bootstrap until every internal consumer shares the same persistence source.
@Injectable()
export class PostgresProjectStore implements ProjectStorePort {
 constructor(private readonly snapshots:ProjectSnapshotRepository){}
 async list():Promise<ProjectSummary[]>{
  try{return await this.snapshots.list();}catch{throw Error('Persistencia de proyectos no disponible');}
 }
 async get(id:string):Promise<ProjectDetail>{
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id))throw Error('Proyecto inválido');
  let project:ProjectDetail|null;
  try{project=await this.snapshots.get(id);}catch{throw Error('Persistencia de proyectos no disponible');}
  if(!project)throw Error('Proyecto no encontrado');
  return project;
 }
 async importWorkbook(data:ProjectImportRequest):Promise<ProjectSummary>{
  const snapshot=buildProjectSnapshot(await readProjectWorkbook(data));
  try{
   if(await this.snapshots.saveSnapshot(snapshot)!=='inserted')throw Error('Project ID collision');
  }catch{throw Error('No se pudo guardar la EDT en PostgreSQL');}
  return summarize(snapshot);
 }
}
