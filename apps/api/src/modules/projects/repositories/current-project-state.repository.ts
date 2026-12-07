import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager} from 'typeorm';
import {canPrepareUnifiedLaunch,type Integrations,type PlannerState} from '@agent/contracts';
import {MultiExecutionCurrentEntity} from '../../multi-agent/entities/multi-execution.entity.js';
import {ExecutionCurrentStateEntity} from '../../orchestration/entities/execution-current-state.entity.js';
import {ProjectCurrentStateEntity} from '../entities/project-current-state.entity.js';
import {IntegrationRevisionEntity} from '../../integrations/entities/integration-revision.entity.js';
import {validateIntegrationSnapshot} from '../../integrations/repositories/integration-snapshot.repository.js';
import {PlanSnapshotRepository} from '../../planning/repositories/plan-snapshot.repository.js';

export interface CurrentProjectState {
 version:number;
 integrations:Integrations;
 planner:PlannerState|null;
 planRevisionHash:string|null;
}
@Injectable()
export class CurrentProjectStateRepository{
 constructor(@InjectDataSource() private readonly db:DataSource,private readonly plans:PlanSnapshotRepository){}
 private async lock(m:EntityManager,id:string){
  if(m.connection!==this.db||!m.queryRunner?.isTransactionActive)throw Error('Active repository transaction required');
  await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['acc-current:'+id]);
 }
 private async read(m:EntityManager,id:string):Promise<CurrentProjectState|null>{
  const pointer=await m.findOneBy(ProjectCurrentStateEntity,{projectId:id});
  if(!pointer)return null;
  const {configuration}=await m.findOneByOrFail(IntegrationRevisionEntity,{projectId:id,revisionId:pointer.integrationRevisionId});
  validateIntegrationSnapshot(configuration);
  const planner=pointer.planRevisionHash?await this.plans.readInTransaction(m,id,pointer.planRevisionHash):null;
  if(pointer.planRevisionHash&&!planner)throw Error('Missing current plan revision');
  return {version:pointer.version,integrations:configuration,planner,planRevisionHash:pointer.planRevisionHash};
 }
 async get(id:string):Promise<CurrentProjectState>{
  return this.db.transaction('REPEATABLE READ',async m=>{
   const state=await this.read(m,id);
   if(!state)throw Error('Project current state not initialized');
   return state;
  });
 }
 // Reserve an unplanned-project launch against the same lock used by project
 // configuration, plan mutation and execution pointer creation.
 async assertFreshLaunchInTransaction(m:EntityManager,id:string,expectedVersion:number):Promise<void>{
  await this.lock(m,id);
  const state=await this.read(m,id);
  if(!state||state.version!==expectedVersion||!canPrepareUnifiedLaunch(state.planner))throw Error('Project state changed or already has a plan');
  if(await m.existsBy(MultiExecutionCurrentEntity,{projectId:id}))throw Error('Project already has multi-agent execution history');
  if(await m.existsBy(ExecutionCurrentStateEntity,{projectId:id}))throw Error('Project already has execution history');
 }
 async assertRecoveryLaunchInTransaction(m:EntityManager,id:string,expectedVersion:number,revision:string):Promise<void>{
  await this.lock(m,id);
  const state=await this.read(m,id);
  if(await m.existsBy(MultiExecutionCurrentEntity,{projectId:id}))throw Error('Project already has multi-agent execution history');
  if(!state||state.version!==expectedVersion||state.planRevisionHash!==revision||state.planner?.phase!=='PLAN_REVIEWED')throw Error('Reviewed project revision changed');
 }
 // Called by the unified launch store inside the same transaction as its
 // authorization/version CAS. The immutable staged revision is retained.
 async promoteLaunchPlanInTransaction(m:EntityManager,id:string,expectedVersion:number,reviewed:PlannerState):Promise<string>{
  await this.assertFreshLaunchInTransaction(m,id,expectedVersion);
  if(reviewed.phase!=='PLAN_REVIEWED'||!reviewed.plan||!reviewed.reviewedAt)throw Error('Invalid execution plan revision');
  const saved=await this.plans.saveSnapshotInTransaction(m,id,reviewed);
  const changed=await m.update(ProjectCurrentStateEntity,{projectId:id,version:expectedVersion},{planRevisionHash:saved.revisionHash,version:expectedVersion+1});
  if(changed.affected!==1)throw Error('Project state changed during promotion');
  return saved.revisionHash;
 }
 // v9 preview publication is NOT execution approval. It installs only the
 // already validated immutable proposal; local review remains a separate CAS.
 async publishPreviewPlanInTransaction(m:EntityManager,id:string,expectedVersion:number,staged:PlannerState):Promise<string>{
  await this.assertFreshLaunchInTransaction(m,id,expectedVersion);
  if(staged.phase!=='AWAITING_REVIEW'||!staged.plan||staged.reviewedAt!==undefined)throw Error('Invalid preview proposal');
  const saved=await this.plans.saveSnapshotInTransaction(m,id,staged);
  const changed=await m.update(ProjectCurrentStateEntity,{projectId:id,version:expectedVersion},{planRevisionHash:saved.revisionHash,version:expectedVersion+1});
  if(changed.affected!==1)throw Error('Project state changed during publication');
  return saved.revisionHash;
 }
 async initializeInTransaction(m:EntityManager,id:string,config:Integrations,planRevisionHash:string|null):Promise<'inserted'|'unchanged'>{
  await this.lock(m,id);
  validateIntegrationSnapshot(config);
  const existing=await this.read(m,id);
  if(existing){
   if(!isDeepStrictEqual(existing.integrations,config)||existing.planRevisionHash!==planRevisionHash)throw Error('Current state differs; no overwrite');
   return 'unchanged';
  }
  const revisionId=randomUUID();
  await m.insert(IntegrationRevisionEntity,{projectId:id,revisionId,configuration:config});
  await m.insert(ProjectCurrentStateEntity,{projectId:id,version:0,integrationRevisionId:revisionId,planRevisionHash});
  const state=await this.read(m,id);
  if(!state||!isDeepStrictEqual(state.integrations,config)||state.planRevisionHash!==planRevisionHash)throw Error('Current state initialization mismatch');
  return 'inserted';
 }
 private async change(id:string,expectedVersion:number,change:{integrations:Integrations}|{planner:PlannerState}):Promise<CurrentProjectState>{
  return this.db.transaction(async m=>{
   await this.lock(m,id);
   const current=await this.read(m,id);
   if(!current||current.version!==expectedVersion)throw Error('Project state changed; reload before retrying');
   if(await m.existsBy(MultiExecutionCurrentEntity,{projectId:id}))throw Error('Multi-agent project configuration and reviewed plan are immutable');
   if('integrations' in change){
    validateIntegrationSnapshot(change.integrations);
    const revisionId=randomUUID();
    await m.insert(IntegrationRevisionEntity,{projectId:id,revisionId,configuration:change.integrations});
    await m.update(ProjectCurrentStateEntity,{projectId:id,version:expectedVersion},{integrationRevisionId:revisionId,version:expectedVersion+1});
   }else{
    const saved=await this.plans.saveSnapshotInTransaction(m,id,change.planner);
    await m.update(ProjectCurrentStateEntity,{projectId:id,version:expectedVersion},{planRevisionHash:saved.revisionHash,version:expectedVersion+1});
   }
   const next=await this.read(m,id);
   if(!next||next.version!==expectedVersion+1||('integrations' in change?!isDeepStrictEqual(next.integrations,change.integrations):JSON.stringify(next.planner)!==JSON.stringify(change.planner)))throw Error('Current state update mismatch');
   return next;
  });
 }
 updateIntegrations(id:string,expectedVersion:number,integrations:Integrations){return this.change(id,expectedVersion,{integrations});}
 updatePlan(id:string,expectedVersion:number,planner:PlannerState){return this.change(id,expectedVersion,{planner});}
}
