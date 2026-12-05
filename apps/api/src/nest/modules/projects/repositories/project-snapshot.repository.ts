import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager} from 'typeorm';
import {ActivityScope,EdtImportStatus,type ProjectDetail,type ProjectSummary,type Activity,type Stage} from '@agent/contracts';
import {summarize} from '../../../../../src/project-workspace.mjs';
import {ProjectEntity} from '../entities/project.entity.js';
import {EdtImportEntity} from '../entities/edt-import.entity.js';
import {EdtStageEntity} from '../entities/edt-stage.entity.js';
import {EdtActivityEntity} from '../entities/edt-activity.entity.js';

@Injectable()
export class ProjectSnapshotRepository {
 constructor(@InjectDataSource() private readonly database:DataSource){}

 private async read(manager:EntityManager,id:string):Promise<ProjectDetail|null>{
  const project=await manager.findOneBy(ProjectEntity,{id});
  if(!project)return null;
  const source=await manager.findOneByOrFail(EdtImportEntity,{projectId:id});
  const stageRows=await manager.find(EdtStageEntity,{where:{projectId:id},order:{position:'ASC'}});
  const activityRows=await manager.find(EdtActivityEntity,{where:{projectId:id},order:{position:'ASC'}});
  const stages:Stage[]=stageRows.map(s=>({code:s.code,title:s.title,start:s.start,end:s.end,deliverable:s.deliverable}));
  const activities:Activity[]=activityRows.map(a=>({
   id:a.id,row:a.row,wbs:a.wbs,stage:a.stage,phase:a.phase,module:a.module,submodule:a.submodule,title:a.title,
   source:a.source,role:a.role,team:a.team,hours:a.hours,roleHours:a.roleHours,description:a.description,scope:a.scope,status:a.status,
  }));
  return {id:project.id,name:project.name,status:project.status,createdAt:project.createdAt.toISOString(),
   source:{filename:source.filename,sha256:source.sha256,sheet:source.sheet,headerRow:source.headerRow},
   activities,stages,assumptions:source.assumptions,weekly:source.weekly,warnings:source.warnings,headerRow:source.headerRow};
 }

 async list():Promise<ProjectSummary[]>{
  return this.database.transaction('REPEATABLE READ',async manager=>{
   const projects=await manager.find(ProjectEntity,{select:{id:true,createdAt:true},order:{createdAt:'DESC',id:'ASC'}});
   const summaries:ProjectSummary[]=[];
   for(const project of projects){
    const snapshot=await this.read(manager,project.id);
    if(!snapshot)throw Error('Project snapshot disappeared');
    summaries.push(summarize(snapshot));
   }
   return summaries;
  });
 }

 get(id:string):Promise<ProjectDetail|null>{
  return this.database.transaction('REPEATABLE READ',manager=>this.read(manager,id));
 }

 // Only snapshots from the existing validated importer belong here. The HTTP
 // request never supplies its own project ID or source digest.
 saveSnapshot(snapshot:ProjectDetail):Promise<'inserted'|'unchanged'>{
  return this.database.transaction(manager=>this.saveSnapshotInTransaction(manager,snapshot));
 }
 async saveSnapshotInTransaction(manager:EntityManager,snapshot:ProjectDetail):Promise<'inserted'|'unchanged'>{
  if(manager.connection!==this.database||!manager.queryRunner?.isTransactionActive)throw Error('Active repository transaction required');
  if(snapshot.headerRow!==snapshot.source.headerRow||snapshot.status!==EdtImportStatus.IMPORTED)throw Error('Invalid EDT snapshot');
   // Serialize same-ID imports even across processes. No update/upsert of
   // historical source IDs, plan associations or previously imported values.
   await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['acc-project:'+snapshot.id]);
   const existing=await this.read(manager,snapshot.id);
   if(existing){
    if(!isDeepStrictEqual(existing,snapshot))throw Error('Existing project snapshot differs; no overwrite');
    return 'unchanged';
   }
   await manager.insert(ProjectEntity,{id:snapshot.id,name:snapshot.name,status:EdtImportStatus.IMPORTED,createdAt:new Date(snapshot.createdAt)});
   await manager.save(EdtImportEntity,manager.create(EdtImportEntity,{
    projectId:snapshot.id,filename:snapshot.source.filename,sha256:snapshot.source.sha256,sheet:snapshot.source.sheet,
    headerRow:snapshot.headerRow,assumptions:snapshot.assumptions,weekly:snapshot.weekly,warnings:snapshot.warnings,
   }));
   const stages=snapshot.stages.map((stage,position)=>({projectId:snapshot.id,position,...stage}));
   const activities=snapshot.activities.map((activity,position)=>({
    ...activity,projectId:snapshot.id,position,scope:activity.scope as ActivityScope,status:activity.status as EdtImportStatus,
   }));
   for(let offset=0;offset<stages.length;offset+=250)await manager.insert(EdtStageEntity,stages.slice(offset,offset+250));
   for(let offset=0;offset<activities.length;offset+=250)await manager.insert(EdtActivityEntity,activities.slice(offset,offset+250));
   // Read back before commit: detect conversion or ordering mismatches and
   // roll back the entire import rather than accept lossy data.
   if(!isDeepStrictEqual(await this.read(manager,snapshot.id),snapshot))throw Error('EDT round-trip mismatch; import rolled back');
   return 'inserted';
 }
}
