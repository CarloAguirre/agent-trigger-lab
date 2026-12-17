import {matchesClaudeLocalEvidence,validIntegrationPrEvidence} from '@agent/contracts';
import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager} from 'typeorm';
import {validLocalCdEvidence,RunnerPhase,PlanningPhase,type RunnerState,type PlannerState} from '@agent/contracts';
import {PlanRevisionEntity} from '../../planning/entities/plan-revision.entity.js';
import {ExecutionSnapshotEntity} from '../entities/execution-snapshot.entity.js';
import {VerificationRunEntity} from '../entities/verification-run.entity.js';
import {HumanCheckpointEntity} from '../entities/human-checkpoint.entity.js';
import {AuditEventEntity} from '../entities/audit-event.entity.js';

type Dict=Record<string,unknown>;
type Verification=Pick<VerificationRunEntity,'position'|'origin'|'activityId'|'commit'|'runId'|'conclusion'|'at'>;
type Human=Pick<HumanCheckpointEntity,'position'|'kind'|'activityId'|'evidence'|'at'>;
type Audit=Pick<AuditEventEntity,'position'|'phase'|'at'>;
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
const sha=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const text=(v:unknown):v is string=>typeof v==='string';
const phase=(v:unknown):v is RunnerPhase=>Object.values(RunnerPhase).includes(v as RunnerPhase);
function object(value:unknown,keys:string):Dict {
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.split(' ').includes(k)))throw Error('Unknown execution snapshot fields');
 return value as Dict;
}
function rows(value:unknown,keys:string):Dict[]{
 if(value===undefined)return [];
 if(!Array.isArray(value))throw Error('Invalid evidence array');
 return value.map(v=>object(v,keys));
}
function date(v:unknown):Date{
 if(typeof v!=='string'||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)throw Error('Invalid evidence date');
 return new Date(v);
}
function noCredentialKeys(value:unknown):void{
 if(!value||typeof value!=='object')return;
 for(const [key,v] of Object.entries(value)){
  if(/token|ticket|password|credential|secret|authorization|cookie/i.test(key)&&key!=='estimatedTokens')throw Error('Live authorization fields are not persisted');
  noCredentialKeys(v);
 }
}
function projectState(s:RunnerState,plan:PlannerState){
 noCredentialKeys(s);
 object(s,'schema projectId executionId repository baseBranch base branch workflowId workflowPath proposalHash phase history resolutions audit lastCommit activityId wbs title paths activityBase commit runId conclusion expiresAt next message reconcileOnly contextObservation repairBase repairEvidence repairAttempts contractVerified resolvedBlockers dependencyReview localCdRequired localCd claudeLocalRequired claudeLocal integrationPrRequired integrationPr maxAgents efficiency postgresRequired parallelRequired');
 if(!uuid(s.projectId)||!uuid(s.executionId)||!hash(s.proposalHash)||!sha(s.base)||!phase(s.phase)||!Number.isSafeInteger(s.workflowId)||Number(s.workflowId)<=0||!(s.schema===undefined||s.schema===2))throw Error('Invalid runner snapshot');
 const engine=s.schema===2?2:1,c=plan.context;
 if(!plan.plan||plan.plan.proposalHash!==s.proposalHash||c.projectId!==s.projectId||c.schema!==engine||
    c.repository.name!==s.repository||c.repository.sha!==s.base||c.repository.workflow.id!==s.workflowId||
    (engine===2?(plan.phase!==PlanningPhase.PLAN_REVIEWED||s.baseBranch!==c.repository.branch||s.workflowPath!==c.repository.workflow.path||s.branch!=='experiment/project-'+s.projectId):
     (c.repository.branch!=='main'||s.branch!=='experiment/taskflow-'+s.projectId||![PlanningPhase.AWAITING_REVIEW,PlanningPhase.PLAN_REVIEWED].includes(plan.phase as PlanningPhase))))throw Error('Execution does not match historical plan');
 const planned=new Set(plan.plan.activities.map(a=>a.id));
 function activity(v:unknown):string{if(!text(v)||!planned.has(v))throw Error('Unknown execution activity');return v;}
 if(s.activityId!==undefined)activity(s.activityId);
 const verification:Verification[]=[],human:Human[]=[],audit:Audit[]=[];
 function verify(v:Dict,position:number,origin:Verification['origin']){
  const id=activity(v.activityId);
  if(!sha(v.commit)||!(v.runId==null||typeof v.runId==='string'&&/^\d+$/.test(v.runId))||!(v.conclusion==null||text(v.conclusion)))throw Error('Invalid CI evidence');
  const local=origin==='history'&&s.claudeLocalRequired===true&&v.runId===null&&v.conclusion==='success'&&matchesClaudeLocalEvidence(v.claudeLocal,{projectId:s.projectId,activityId:id,proposalHash:s.proposalHash,repository:s.repository,branch:s.branch,base:String(v.base),commit:String(v.commit)});
  if(origin!=='current'&&(!v.runId||!v.conclusion)&&!local)throw Error('Incomplete recorded CI evidence');
  if(origin==='history'&&local&&((s.postgresRequired===true)!==!!(v.claudeLocal as {postgres?:unknown}).postgres))throw Error('Invalid PostgreSQL history evidence');
  if(origin==='history'&&(s.claudeLocalRequired===true?!local:v.claudeLocal!==undefined))throw Error('Invalid Claude local history evidence');
  verification.push({position,origin,activityId:id,commit:v.commit,runId:(v.runId??null) as string|null,conclusion:(v.conclusion??null) as string|null,at:v.at===undefined?null:date(v.at)});
 }
 function checkpoint(v:Dict,position:number,kind:Human['kind'],evidence:unknown,at:unknown){
  if(!text(evidence)||!evidence.trim())throw Error('Missing human evidence');
  human.push({position,kind,activityId:activity(v.activityId),evidence,at:date(at)});
 }
 rows(s.history,'activityId wbs title base commit runId conclusion contractVerified scopeVerified repairOf evidence at localCd claudeLocal').forEach((v,i)=>{
  if(v.conclusion==='human_accepted')checkpoint(v,i,'acceptance',v.evidence,v.at);
  else verify(v,i,'history');
  if(v.repairOf!==undefined)object(v.repairOf,'activityId commit runId conclusion at');
  if(v.localCd!==undefined&&(!validLocalCdEvidence(v.localCd)||v.localCd.status!=='PASS'||v.localCd.commit!==v.commit||v.localCd.runId!==v.runId||v.conclusion!=='success'))throw Error('Invalid local CD history evidence');
 });
 rows(s.repairAttempts,'activityId commit runId conclusion at').forEach((v,i)=>verify(v,i,'repair'));
 if(s.integrationPrRequired!==undefined&&(s.integrationPrRequired!==true||s.schema!==2))throw Error('Invalid integration PR policy');
 if(s.integrationPr!==undefined&&(s.integrationPrRequired!==true||!validIntegrationPrEvidence(s.integrationPr)||s.integrationPr.head!==s.lastCommit||s.integrationPr.base!==s.base))throw Error('Invalid integration PR evidence');
 if(s.claudeLocalRequired!==undefined&&(s.claudeLocalRequired!==true||s.schema!==2||s.localCdRequired!==undefined))throw Error('Invalid Claude local policy');
 if(s.maxAgents!==undefined&&(s.schema!==2||s.claudeLocalRequired!==true||typeof s.maxAgents!=='number'||!Number.isInteger(s.maxAgents)||s.maxAgents<2||s.maxAgents>5))throw Error('Invalid Claude team capacity');
 if(s.parallelRequired!==undefined&&(s.schema!==2||s.claudeLocalRequired!==true||s.parallelRequired!==true||typeof s.maxAgents!=='number'||s.maxAgents<2))throw Error('Invalid parallel execution policy');
 if(s.postgresRequired!==undefined&&(s.schema!==2||s.claudeLocalRequired!==true||s.postgresRequired!==true))throw Error('Invalid PostgreSQL infrastructure policy');
 if(s.efficiency!==undefined&&(s.schema!==2||s.claudeLocalRequired!==true||!['ECONOMY','DEEP'].includes(String(s.efficiency))))throw Error('Invalid Claude efficiency profile');
 if(s.claudeLocal!=null&&(s.claudeLocalRequired!==true||!matchesClaudeLocalEvidence(s.claudeLocal,{projectId:s.projectId,activityId:String(s.activityId),proposalHash:s.proposalHash,repository:s.repository,branch:s.branch,base:String(s.activityBase),commit:String(s.commit)})||s.runId!==null))throw Error('Invalid current Claude evidence');
 if(s.claudeLocal!=null&&((s.postgresRequired===true)!==!!(s.claudeLocal as {postgres?:unknown}).postgres))throw Error('Invalid PostgreSQL current evidence');
 if(s.localCdRequired!==undefined&&(s.localCdRequired!==true||s.schema!==2))throw Error('Invalid local CD policy');
 if(s.localCd!=null&&(!validLocalCdEvidence(s.localCd)||s.localCd.commit!==s.commit||s.localCd.runId!==s.runId||s.schema!==2))throw Error('Invalid local CD current evidence');
 if(s.commit!=null)verify({activityId:s.activityId,commit:s.commit,runId:s.runId,conclusion:s.conclusion},0,'current');
 rows(s.resolutions,'activityId index text evidence at').forEach((v,i)=>checkpoint(v,i,'blocker_resolution',v.evidence,v.at));
 if(s.dependencyReview!==undefined){
  const review=object(s.dependencyReview,'proposalHash selections reviewedAt');
  if(review.proposalHash!==s.proposalHash)throw Error('Dependency review hash mismatch');
  rows(review.selections,'activityId index text dependencies').forEach((v,i)=>checkpoint(v,i,'dependency_review',v.text,review.reviewedAt));
 }
 rows(s.audit,'phase at').forEach((v,position)=>{if(!phase(v.phase))throw Error('Invalid audit phase');audit.push({position,phase:v.phase,at:date(v.at)});});
 if(!audit.length||audit.at(-1)?.phase!==s.phase)throw Error('Audit phase mismatch');
 return {engine,verification,human,audit};
}

@Injectable()
export class ExecutionSnapshotRepository{
 constructor(@InjectDataSource() private readonly db:DataSource){}
 private async plan(manager:EntityManager,projectId:string,revisionHash:string){
  const row=await manager.findOneByOrFail(PlanRevisionEntity,{projectId,revisionHash});
  if(digest(row.stateJson)!==revisionHash)throw Error('Plan revision digest mismatch');
  return JSON.parse(row.stateJson) as PlannerState;
 }
 async readInTransaction(manager:EntityManager,projectId:string,snapshotHash:string):Promise<{revisionHash:string;state:RunnerState}|null>{
  const row=await manager.findOneBy(ExecutionSnapshotEntity,{projectId,snapshotHash});
  if(!row)return null;
  if(digest(row.stateJson)!==snapshotHash)throw Error('Execution snapshot digest mismatch');
  const state=JSON.parse(row.stateJson) as RunnerState;
  const p=projectState(state,await this.plan(manager,projectId,row.revisionHash));
  if(state.projectId!==projectId||row.engineSchema!==p.engine||row.executionId!==state.executionId||row.phase!==state.phase||row.repository!==state.repository||row.branch!==state.branch||row.base!==state.base||row.workflowId!==String(state.workflowId)||row.proposalHash!==state.proposalHash)throw Error('Execution metadata mismatch');
  const where={projectId,snapshotHash};
  const v=(await manager.find(VerificationRunEntity,{where})).map(({position,origin,activityId,commit,runId,conclusion,at})=>({position,origin,activityId,commit,runId,conclusion,at}));
  const h=(await manager.find(HumanCheckpointEntity,{where})).map(({position,kind,activityId,evidence,at})=>({position,kind,activityId,evidence,at}));
  const a=(await manager.find(AuditEventEntity,{where,order:{position:'ASC'}})).map(({position,phase,at})=>({position,phase,at}));
  const sortV=(x:Verification[])=>x.sort((a,b)=>a.origin.localeCompare(b.origin)||a.position-b.position);
  const sortH=(x:Human[])=>x.sort((a,b)=>a.kind.localeCompare(b.kind)||a.position-b.position);
  if(!isDeepStrictEqual(sortV(v),sortV(p.verification))||!isDeepStrictEqual(sortH(h),sortH(p.human))||!isDeepStrictEqual(a,p.audit))throw Error('Execution evidence projection mismatch');
  return {revisionHash:row.revisionHash,state};
 }
 get(projectId:string,snapshotHash:string){return this.db.transaction('REPEATABLE READ',m=>this.readInTransaction(m,projectId,snapshotHash));}
 saveSnapshot(revisionHash:string,state:RunnerState):Promise<{snapshotHash:string;outcome:'inserted'|'unchanged'}>{
  return this.db.transaction(m=>this.saveSnapshotInTransaction(m,revisionHash,state));
 }
 async saveSnapshotInTransaction(m:EntityManager,revisionHash:string,state:RunnerState):Promise<{snapshotHash:string;outcome:'inserted'|'unchanged'}>{
  if(m.connection!==this.db||!m.queryRunner?.isTransactionActive)throw Error('Active repository transaction required');
  if(!hash(revisionHash)||!uuid(state.projectId))throw Error('Invalid snapshot identity');
  const stateJson=JSON.stringify(state),snapshotHash=digest(stateJson),projectId=state.projectId;
  if(Buffer.byteLength(stateJson)>8388608)throw Error('Execution snapshot too large');
   await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['acc-execution:'+projectId]);
   const p=projectState(state,await this.plan(m,projectId,revisionHash));
   const previous=await this.readInTransaction(m,projectId,snapshotHash);
   if(previous){if(previous.revisionHash!==revisionHash)throw Error('Snapshot associated with different revision');return {snapshotHash,outcome:'unchanged'};}
   await m.insert(ExecutionSnapshotEntity,{projectId,snapshotHash,revisionHash,executionId:state.executionId,engineSchema:p.engine,phase:state.phase as RunnerPhase,repository:state.repository,branch:state.branch,base:state.base,workflowId:String(state.workflowId),proposalHash:state.proposalHash,stateJson});
   const scope={projectId,snapshotHash};
   for(const [entity,entries] of [[VerificationRunEntity,p.verification],[HumanCheckpointEntity,p.human],[AuditEventEntity,p.audit]] as const){
    for(let i=0;i<entries.length;i+=250)await m.insert(entity,entries.slice(i,i+250).map(entry=>({...scope,...entry})));
   }
   const restored=await this.readInTransaction(m,projectId,snapshotHash);
   if(JSON.stringify(restored?.state)!==stateJson)throw Error('Execution round-trip mismatch');
   return {snapshotHash,outcome:'inserted'};
 }
}
