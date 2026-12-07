import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager} from 'typeorm';
import {RunnerPhase,type RunnerState} from '@agent/contracts';
import {MultiExecutionCurrentEntity} from '../../multi-agent/entities/multi-execution.entity.js';
import {ExecutionCurrentStateEntity} from '../entities/execution-current-state.entity.js';
import {ExecutionSnapshotRepository} from './execution-snapshot.repository.js';
import {ProjectCurrentStateEntity} from '../../projects/entities/project-current-state.entity.js';

export type EngineSchema=1|2;
export interface CurrentExecutionState {
 version:number;
 snapshotHash:string;
 revisionHash:string;
 state:RunnerState;
}
const active=new Set<string>([RunnerPhase.PREPARING,RunnerPhase.WAITING_COMMIT,RunnerPhase.WAITING_CI]);
const engineOf=(s:RunnerState):EngineSchema=>s.schema===2?2:1;
function prefix(before:RunnerState,after:RunnerState,key:string){
 const a=before[key]??[],b=after[key]??[];
 if(!Array.isArray(a)||!Array.isArray(b)||b.length<a.length||!isDeepStrictEqual(a,b.slice(0,a.length)))throw Error('Execution history cannot be rewritten: '+key);
}

@Injectable()
export class CurrentExecutionStateRepository{
 constructor(@InjectDataSource() private readonly db:DataSource,private readonly snapshots:ExecutionSnapshotRepository){}
 private async lock(m:EntityManager,id:string){
  if(m.connection!==this.db||!m.queryRunner?.isTransactionActive)throw Error('Active repository transaction required');
  // Same lock as configuration/planning mutations, then the snapshot lock.
  await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['acc-current:'+id]);
 }
 private async read(m:EntityManager,id:string,engine:EngineSchema):Promise<CurrentExecutionState|null>{
  const pointer=await m.findOneBy(ExecutionCurrentStateEntity,{projectId:id,engineSchema:engine});
  if(!pointer)return null;
  const snapshot=await this.snapshots.readInTransaction(m,id,pointer.snapshotHash);
  if(!snapshot||engineOf(snapshot.state)!==engine)throw Error('Execution pointer mismatch');
  return {version:pointer.version,snapshotHash:pointer.snapshotHash,...snapshot};
 }
 async readForRecoveryInTransaction(m:EntityManager,id:string){
  await this.lock(m,id);
  if(await this.read(m,id,1))throw Error('Historical pilot execution exists');
  return this.read(m,id,2);
 }
 get(id:string,engine:EngineSchema){return this.db.transaction('REPEATABLE READ',m=>this.read(m,id,engine));}
 async initializeInTransaction(m:EntityManager,revisionHash:string,state:RunnerState){
  await this.lock(m,state.projectId);
  if(active.has(state.phase))throw Error('Active historical runner; stop and reconcile first');
  const id=state.projectId,engine=engineOf(state);
  const saved=await this.snapshots.saveSnapshotInTransaction(m,revisionHash,state);
  const previous=await this.read(m,id,engine);
  if(previous){
   if(previous.snapshotHash!==saved.snapshotHash||previous.revisionHash!==revisionHash)throw Error('Current execution differs; no overwrite');
   return {snapshotOutcome:saved.outcome,pointerOutcome:'unchanged' as const};
  }
  await m.insert(ExecutionCurrentStateEntity,{projectId:id,engineSchema:engine,version:0,snapshotHash:saved.snapshotHash});
  return {snapshotOutcome:saved.outcome,pointerOutcome:'inserted' as const};
 }

 // Storage boundary only: callers still own the domain state machine and
 // authorization. Persist before exposing any new external operation.
 async append(revisionHash:string,state:RunnerState,expectedVersion:number|null,expectedProjectVersion?:number):Promise<CurrentExecutionState>{
  return this.db.transaction(async m=>{
   const id=state.projectId,engine=engineOf(state);
   await this.lock(m,id);
   if(await m.existsBy(MultiExecutionCurrentEntity,{projectId:id}))throw Error('Multi-agent execution history exists');
   const previous=await this.read(m,id,engine);
   if((previous?.version??null)!==expectedVersion)throw Error('Execution state changed; reload before retrying');
   if(previous){
    if(previous.revisionHash!==revisionHash)throw Error('Execution plan revision cannot change');
    if(previous.state.localCdRequired===true&&state.localCdRequired!==true)throw Error('Local CD gate cannot be removed from an existing execution');
    for(const key of ['audit','history','resolutions','repairAttempts'])prefix(previous.state,state,key);
   }else if(state.phase!==RunnerPhase.PREPARING)throw Error('New execution must begin in PREPARING');
   // Active writes are tied to the exact reviewed project state. Terminal
   // writes (including Stop and recovery) remain possible after config changes.
   if(active.has(state.phase)||!previous||expectedProjectVersion!==undefined){
    const current=await m.findOneByOrFail(ProjectCurrentStateEntity,{projectId:id});
    if(expectedProjectVersion===undefined||current.version!==expectedProjectVersion||current.planRevisionHash!==revisionHash)throw Error('Project state changed; reload before retrying');
   }
   const saved=await this.snapshots.saveSnapshotInTransaction(m,revisionHash,state);
   if(previous?.snapshotHash===saved.snapshotHash)return previous;
   const version=previous?previous.version+1:0;
   if(previous){
    const result=await m.update(ExecutionCurrentStateEntity,{projectId:id,engineSchema:engine,version:previous.version},{snapshotHash:saved.snapshotHash,version});
    if(result.affected!==1)throw Error('Execution state changed; reload before retrying');
   }else await m.insert(ExecutionCurrentStateEntity,{projectId:id,engineSchema:engine,version,snapshotHash:saved.snapshotHash});
   const next=await this.read(m,id,engine);
   if(!next||next.version!==version||JSON.stringify(next.state)!==JSON.stringify(state))throw Error('Execution pointer update mismatch');
   return next;
  });
 }
 // For an exclusive offline recovery caller only. Never restores a live
 // session or emits a turn. The future runtime must revoke MCP separately.
 async markInterrupted(id:string,engine:EngineSchema,expectedVersion:number,at:Date):Promise<CurrentExecutionState>{
  const current=await this.get(id,engine);
  if(!current||current.version!==expectedVersion)throw Error('Execution state changed; reload before retrying');
  if(!active.has(current.state.phase))return current;
  if(!Array.isArray(current.state.audit))throw Error('Invalid execution audit');
  return this.append(current.revisionHash,{...current.state,phase:RunnerPhase.INTERRUPTED,
   message:'Backend reiniciado. Reanuda para reconciliar la rama antes de emitir otra solicitud.',
   audit:[...current.state.audit,{phase:RunnerPhase.INTERRUPTED,at:at.toISOString()}]},expectedVersion);
 }
}
