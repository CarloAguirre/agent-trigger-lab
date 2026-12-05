import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager} from 'typeorm';
import {ExecutionMode,PlanningPhase,type PlannerState,type PlannedActivity,type ScopedPlannedActivity} from '@agent/contracts';
import {validatePlan} from '../../../../../src/planner.mjs';
import {EdtImportEntity} from '../../projects/entities/edt-import.entity.js';
import {EdtActivityEntity} from '../../projects/entities/edt-activity.entity.js';
import {PlanRevisionEntity} from '../entities/plan-revision.entity.js';
import {PlannedActivityEntity} from '../entities/planned-activity.entity.js';
import {ActivityDependencyEntity} from '../entities/activity-dependency.entity.js';

const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const hashOk=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const dateOk=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function validate(projectId:string,state:PlannerState){
 const keys=['phase','context','pstackRef','createdAt',...(state.chatUrl!==undefined?['chatUrl']:[]),...(state.plan!==undefined?['plan']:[]),...(state.reviewedAt!==undefined?['reviewedAt']:[])];
 if(Object.keys(state).length!==keys.length||!keys.every(k=>Object.hasOwn(state,k))||
    !Object.values(PlanningPhase).includes(state.phase as PlanningPhase)||!dateOk(state.createdAt)||typeof state.pstackRef!=='string'||
    state.context?.projectId!==projectId||![1,2].includes(state.context.schema))throw Error('Invalid planner snapshot');
 const {contextHash,...context}=state.context;
 if(!hashOk(contextHash)||digest(JSON.stringify(context))!==contextHash)throw Error('Invalid context hash');
 if(state.phase===PlanningPhase.CONTEXT_READY){
  if(state.plan!==undefined||state.reviewedAt!==undefined)throw Error('Invalid context-ready snapshot');
  return;
 }
 const plan=state.plan;
 if(!plan||!hashOk(plan.proposalHash)||!Array.isArray(plan.activities)||!Array.isArray(plan.order)||
    Object.keys(plan).length!==3)throw Error('Invalid plan snapshot');
 if(state.phase===PlanningPhase.PLAN_REVIEWED?!dateOk(state.reviewedAt):state.reviewedAt!==undefined)throw Error('Invalid review snapshot');
 // Existing stored activities are topologically sorted, not the original proposal order.
 // Validate domain rules but NEVER replace or claim to recompute the original proposal hash.
 const checked=validatePlan(state.context,{contextHash,activities:plan.activities});
 if(!isDeepStrictEqual(checked.order,plan.order)||!isDeepStrictEqual(checked.activities,plan.activities))throw Error('Invalid stored plan order');
}

@Injectable()
export class PlanSnapshotRepository {
 constructor(@InjectDataSource() private readonly db:DataSource){}
 async readInTransaction(manager:EntityManager,projectId:string,revisionHash:string):Promise<PlannerState|null>{
  const row=await manager.findOneBy(PlanRevisionEntity,{projectId,revisionHash});
  if(!row)return null;
  if(digest(row.stateJson)!==revisionHash)throw Error('Planner snapshot digest mismatch');
  const state=JSON.parse(row.stateJson) as PlannerState;
  validate(projectId,state);
  if(row.phase!==state.phase||row.contextHash!==state.context.contextHash||row.proposalHash!==(state.plan?.proposalHash??null)||
     row.createdAt.toISOString()!==state.createdAt||(row.reviewedAt?.toISOString()??null)!==(state.reviewedAt??null))throw Error('Plan metadata mismatch');
  const planned=await manager.find(PlannedActivityEntity,{where:{projectId,revisionHash},order:{position:'ASC'}});
  const dependencies=await manager.find(ActivityDependencyEntity,{where:{projectId,revisionHash},order:{position:'ASC'}});
  const byActivity=new Map<string,ActivityDependencyEntity[]>();
  for(const dep of dependencies){const group=byActivity.get(dep.activityId)??[];group.push(dep);byActivity.set(dep.activityId,group);}
  const projection:(PlannedActivity|ScopedPlannedActivity)[]=planned.map((a,index)=>{
   if(a.position!==index)throw Error('Invalid plan position');
   const deps=(byActivity.get(a.activityId)??[]).map((d,i)=>{if(d.position!==i)throw Error('Invalid dependency position');return d.dependsOnId;});
   return {id:a.activityId,mode:a.mode,objective:a.objective,validation:a.validation,dependencies:deps,acceptance:a.acceptance,blockers:a.blockers,principles:a.principles,...(a.paths===null?{}:{paths:a.paths})};
  });
  if(!isDeepStrictEqual(projection,state.plan?.activities??[]))throw Error('Plan projection mismatch');
  return state;
 }
 get(projectId:string,revisionHash:string){return this.db.transaction('REPEATABLE READ',manager=>this.readInTransaction(manager,projectId,revisionHash));}
 saveSnapshot(projectId:string,state:PlannerState):Promise<{revisionHash:string;outcome:'inserted'|'unchanged'}>{
  return this.db.transaction(manager=>this.saveSnapshotInTransaction(manager,projectId,state));
 }
 async saveSnapshotInTransaction(manager:EntityManager,projectId:string,state:PlannerState):Promise<{revisionHash:string;outcome:'inserted'|'unchanged'}>{
  if(manager.connection!==this.db||!manager.queryRunner?.isTransactionActive)throw Error('Active repository transaction required');
  validate(projectId,state);
  const stateJson=JSON.stringify(state),revisionHash=digest(stateJson);
  if(Buffer.byteLength(stateJson)>524288)throw Error('Plan snapshot too large');
   await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['acc-plan:'+projectId]);
   const source=await manager.findOneByOrFail(EdtImportEntity,{projectId});
   if(source.sha256!==state.context.edtSha)throw Error('EDT digest mismatch');
   const rows=await manager.find(EdtActivityEntity,{where:{projectId},order:{position:'ASC'}});
   const original=rows.map(a=>({id:a.id,wbs:a.wbs,row:a.row,title:a.title,role:a.role,scope:a.scope,stage:a.stage,description:a.description}));
   if(!isDeepStrictEqual(original,state.context.activities))throw Error('Plan source activities mismatch');
   const existing=await this.readInTransaction(manager,projectId,revisionHash);
   if(existing)return {revisionHash,outcome:'unchanged'};
   await manager.insert(PlanRevisionEntity,{projectId,revisionHash,contextHash:state.context.contextHash,proposalHash:state.plan?.proposalHash??null,
    phase:state.phase as PlanningPhase,createdAt:new Date(state.createdAt),reviewedAt:state.reviewedAt?new Date(state.reviewedAt):null,stateJson});
   const activities=state.plan?.activities??[];
   const planned=activities.map((a,position)=>({projectId,revisionHash,activityId:a.id,position,mode:a.mode as ExecutionMode,objective:a.objective,
    validation:a.validation,acceptance:a.acceptance,blockers:a.blockers,principles:a.principles,paths:'paths' in a?(a as ScopedPlannedActivity).paths:null}));
   const dependencies=activities.flatMap(a=>a.dependencies.map((dependsOnId,position)=>({projectId,revisionHash,activityId:a.id,dependsOnId,position})));
   if(planned.length)await manager.insert(PlannedActivityEntity,planned);
   for(let i=0;i<dependencies.length;i+=250)await manager.insert(ActivityDependencyEntity,dependencies.slice(i,i+250));
   const saved=await this.readInTransaction(manager,projectId,revisionHash);
   if(JSON.stringify(saved)!==stateJson)throw Error('Planner round-trip mismatch');
   return {revisionHash,outcome:'inserted'};
 }
}
