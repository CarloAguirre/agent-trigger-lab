import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager,In} from 'typeorm';
import {canResumeUnifiedRunner,unifiedId,type UnifiedLaunchPhase,type PlannerState} from '@agent/contracts';
import {CurrentExecutionStateRepository} from './current-execution-state.repository.js';
import {exact,hash} from '@agent/contracts/planning';
import {CurrentProjectStateRepository} from '../../projects/repositories/current-project-state.repository.js';
import {PlanSnapshotRepository} from '../../planning/repositories/plan-snapshot.repository.js';
import {UnifiedLaunchEntity,UnifiedLaunchEventEntity} from '../entities/unified-launch.entity.js';
import {validateUnifiedScope} from '../domain/unified-launch-policy.js';
import type {UnifiedLaunchRecord,UnifiedLaunchStore} from '../services/unified-launch-lifecycle.js';

const hex=(v:unknown):boolean=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const terminal=(phase:UnifiedLaunchPhase)=>phase==='STOPPED'||phase==='EXPIRED';
const transitions:Record<UnifiedLaunchPhase,readonly UnifiedLaunchPhase[]>={
 WAITING_LINK:['LINKED','PLAN_VALIDATED','STOPPED','EXPIRED'],LINKED:['PLAN_VALIDATED','STOPPED','EXPIRED'],
 PLAN_VALIDATED:['RUNNING','STOPPED','EXPIRED'],RUNNING:['PAUSED','STOPPED','EXPIRED'],
 PAUSED:['PLAN_VALIDATED','STOPPED','EXPIRED'],STOPPED:[],EXPIRED:[]
};
function validate(s:UnifiedLaunchRecord){
 if(!exact(s,['grant','version','phase','bootstrapDigest','bootstrapExpiresAt','sessionDigest','decision','projectVersion','contextRevisionHash','planRevisionHash',...(s.executionAuthorized!==undefined?['executionAuthorized']:[]),...(s.promotedRevisionHash!==undefined?['promotedRevisionHash']:[]),...(s.recoveryFrom!==undefined?['recoveryFrom']:[])])||
 !Object.hasOwn(transitions,s.phase)||!Number.isSafeInteger(s.version)||s.version<0||
 !exact(s.grant,['schema','id','projectId','contextHash','edtSha','repository','baseBranch','baseSha','developmentBranch','workflowId','workflowPath','methodologyCommit','scope','issuedAt','expiresAt'])||
 s.grant.schema!==1||!Number.isSafeInteger(s.grant.issuedAt)||!Number.isSafeInteger(s.grant.expiresAt)||!Number.isSafeInteger(s.bootstrapExpiresAt)||s.bootstrapExpiresAt<=s.grant.issuedAt||s.bootstrapExpiresAt>s.grant.expiresAt)throw Error('Invalid unified launch record');
 if(s.executionAuthorized!==undefined&&s.executionAuthorized!==true||s.promotedRevisionHash!==undefined&&(!s.executionAuthorized||!hex(s.promotedRevisionHash)||!s.decision))throw Error('Invalid execution authorization');
 if(s.recoveryFrom!==undefined&&(!unifiedId(s.recoveryFrom)||s.recoveryFrom===s.grant.id||!s.executionAuthorized||!s.promotedRevisionHash||!s.decision||!s.planRevisionHash))throw Error('Invalid recovery reference');
 validateUnifiedScope(s.grant.scope);
 if(!Number.isSafeInteger(s.projectVersion)||s.projectVersion<0)throw Error('Invalid launch project version');
 if(!hex(s.contextRevisionHash)||(s.decision===null?s.planRevisionHash!==null:!hex(s.planRevisionHash)))throw Error('Invalid launch plan reference');
 if(s.phase==='WAITING_LINK'?(s.version!==0||!hex(s.bootstrapDigest)||s.sessionDigest!==null||(!s.recoveryFrom&&s.decision!==null)):
 s.bootstrapDigest!==null||(terminal(s.phase)?s.sessionDigest!==null:!hex(s.sessionDigest)))throw Error('Invalid credential state');
 if(s.phase==='LINKED'&&s.decision!==null||['PLAN_VALIDATED','RUNNING','PAUSED'].includes(s.phase)&&s.decision===null)throw Error('Invalid decision state');
 if(s.decision!==null&&(!exact(s.decision,['proposalHash','agentActivityIds','humanActivityIds'])||!hex(s.decision.proposalHash)||
 ![s.decision.agentActivityIds,s.decision.humanActivityIds].every(ids=>Array.isArray(ids)&&ids.length<=100&&ids.every(id=>typeof id==='string'&&id.length>0&&id.length<=200)&&new Set(ids).size===ids.length)))throw Error('Invalid launch decision');
}
function encode(s:UnifiedLaunchRecord){
 validate(s);const recordJson=JSON.stringify(s);
 if(Buffer.byteLength(recordJson)>131072)throw Error('Unified launch record too large');
 return {id:s.grant.id,projectId:s.grant.projectId,phase:s.phase,version:s.version,recordJson,recordHash:digest(recordJson)};
}
function decode(row:UnifiedLaunchEntity):UnifiedLaunchRecord{
 if(digest(row.recordJson)!==row.recordHash)throw Error('Unified launch digest mismatch');
 const s=JSON.parse(row.recordJson) as UnifiedLaunchRecord;validate(s);
 if(s.grant.id!==row.id||s.grant.projectId!==row.projectId||s.version!==row.version||s.phase!==row.phase)throw Error('Unified launch metadata mismatch');
 return s;
}
@Injectable()
export class PostgresUnifiedLaunchStore implements UnifiedLaunchStore{
 constructor(@InjectDataSource() private readonly db:DataSource,private readonly plans:PlanSnapshotRepository,private readonly current:CurrentProjectStateRepository,private readonly executions:CurrentExecutionStateRepository){}
 private event(m:EntityManager,s:UnifiedLaunchRecord){
  return m.insert(UnifiedLaunchEventEntity,{launchId:s.grant.id,version:s.version,phase:s.phase,proposalHash:s.decision?.proposalHash??null,at:new Date()});
 }
 async insert(s:UnifiedLaunchRecord,prepared:PlannerState):Promise<void>{
  if(s.recoveryFrom||s.phase!=='WAITING_LINK'||s.version!==0||prepared.phase!=='CONTEXT_READY'||prepared.context.contextHash!==s.grant.contextHash||prepared.context.projectId!==s.grant.projectId||hash(prepared)!==s.contextRevisionHash)throw Error('Invalid initial launch state');
  const data=encode(s);
  await this.db.transaction(async m=>{
   await this.current.assertFreshLaunchInTransaction(m,s.grant.projectId,s.projectVersion);
   const saved=await this.plans.saveSnapshotInTransaction(m,s.grant.projectId,prepared);
   if(saved.revisionHash!==s.contextRevisionHash)throw Error('Launch context revision mismatch');
   await m.insert(UnifiedLaunchEntity,data);await this.event(m,s);
  });
 }
 private async assertRecovery(m:EntityManager,s:UnifiedLaunchRecord){
  if(!s.recoveryFrom||!s.promotedRevisionHash||!s.decision)throw Error('Recovery not authorized');
  await this.current.assertRecoveryLaunchInTransaction(m,s.grant.projectId,s.projectVersion+1,s.promotedRevisionHash);
  const prior=decode(await m.findOneByOrFail(UnifiedLaunchEntity,{id:s.recoveryFrom}));
  const identity=(g:UnifiedLaunchRecord['grant'])=>{const {id,issuedAt,expiresAt,...rest}=g;return rest};
  if(!terminal(prior.phase)||prior.executionAuthorized!==true||prior.projectVersion!==s.projectVersion||prior.promotedRevisionHash!==s.promotedRevisionHash||prior.contextRevisionHash!==s.contextRevisionHash||prior.planRevisionHash!==s.planRevisionHash||!isDeepStrictEqual(prior.decision,s.decision)||!isDeepStrictEqual(identity(prior.grant),identity(s.grant)))throw Error('Recovery authorization mismatch');
  const execution=await this.executions.readForRecoveryInTransaction(m,s.grant.projectId),run=execution?.state;
  if(!execution||execution.revisionHash!==s.promotedRevisionHash||!run||run.schema!==2||!canResumeUnifiedRunner(run.phase)||run.projectId!==s.grant.projectId||run.proposalHash!==s.decision.proposalHash||run.repository!==s.grant.repository||run.branch!==s.grant.developmentBranch||run.base!==s.grant.baseSha)throw Error('Runner not recoverable');
 }
 async recoverySource(projectId:string,revision:string):Promise<UnifiedLaunchRecord|null>{
  const rows=await this.db.manager.find(UnifiedLaunchEntity,{where:{projectId,phase:In(['STOPPED','EXPIRED'] as UnifiedLaunchPhase[])}});
  return rows.map(decode).filter(s=>s.executionAuthorized===true&&s.promotedRevisionHash===revision&&s.decision!==null).sort((a,b)=>b.grant.issuedAt-a.grant.issuedAt)[0]??null;
 }
 async insertRecovery(s:UnifiedLaunchRecord):Promise<void>{
  if(s.phase!=='WAITING_LINK'||s.version!==0||!s.recoveryFrom)throw Error('Invalid recovery state');
  const data=encode(s);
  await this.db.transaction(async m=>{await this.assertRecovery(m,s);await m.insert(UnifiedLaunchEntity,data);await this.event(m,s)});
 }
 readPlanning(projectId:string,revisionHash:string){return this.plans.get(projectId,revisionHash);}
 async active():Promise<UnifiedLaunchRecord|null>{
  const rows=await this.db.manager.find(UnifiedLaunchEntity,{where:{phase:In(['WAITING_LINK','LINKED','PLAN_VALIDATED','RUNNING','PAUSED'] as UnifiedLaunchPhase[])}});
  if(rows.length>1)throw Error('Multiple active unified launches');
  return rows.length?decode(rows[0]):null;
 }
 async read(id:string):Promise<UnifiedLaunchRecord|null>{
  const row=await this.db.manager.findOneBy(UnifiedLaunchEntity,{id});
  return row?decode(row):null;
 }
 // Called during runtime recovery/shutdown only after exclusive ownership.
 // Never restore a credential or infer that an external turn was cancelled.
 async revokeActive():Promise<number>{
  return this.db.transaction(async m=>{
   const rows=await m.find(UnifiedLaunchEntity,{where:{phase:In(['WAITING_LINK','LINKED','PLAN_VALIDATED','RUNNING','PAUSED'] as UnifiedLaunchPhase[])}});
   if(rows.length>1)throw Error('Multiple active unified launches');
   if(!rows.length)return 0;
   const old=decode(rows[0]);
   const next:UnifiedLaunchRecord={...old,version:old.version+1,phase:'STOPPED',bootstrapDigest:null,sessionDigest:null};
   const data=encode(next);
   const result=await m.update(UnifiedLaunchEntity,{id:data.id,version:old.version},{version:data.version,phase:data.phase,recordJson:data.recordJson,recordHash:data.recordHash});
   if(result.affected!==1)throw Error('Unified launch changed during recovery');
   await this.event(m,next);
   return 1;
  });
 }
 // Internal coordinator boundary. No public caller supplies a plan body,
 // project, repository, reviewed timestamp or expanded scope.
 async promoteForExecution(id:string,version:number,proposalHash:string,now=Date.now()):Promise<string>{
  if(!Number.isSafeInteger(now)||!hex(proposalHash))throw Error('Invalid execution request');
  return this.db.transaction(async m=>{
   const row=await m.findOneBy(UnifiedLaunchEntity,{id});
   if(!row||row.version!==version)throw Error('Launch changed before execution');
   const s=decode(row);
   if(s.executionAuthorized!==true||s.phase!=='PLAN_VALIDATED'||s.promotedRevisionHash!==undefined||s.decision?.proposalHash!==proposalHash||!s.planRevisionHash||now<s.grant.issuedAt||now>=s.grant.expiresAt)throw Error('Execution not authorized');
   // Current project lock comes before the launch CAS, matching staging.
   await this.current.assertFreshLaunchInTransaction(m,s.grant.projectId,s.projectVersion);
   const staged=await this.plans.readInTransaction(m,s.grant.projectId,s.planRevisionHash);
   if(!staged||hash(staged)!==s.planRevisionHash||staged.phase!=='AWAITING_REVIEW'||staged.plan?.proposalHash!==proposalHash||staged.context.contextHash!==s.grant.contextHash)throw Error('Invalid staged execution plan');
   const reviewed:PlannerState={...staged,phase:'PLAN_REVIEWED',reviewedAt:new Date(now).toISOString()};
   const revision=await this.current.promoteLaunchPlanInTransaction(m,s.grant.projectId,s.projectVersion,reviewed);
   const next={...s,version:s.version+1,promotedRevisionHash:revision},data=encode(next);
   const changed=await m.update(UnifiedLaunchEntity,{id,version},{version:data.version,recordJson:data.recordJson,recordHash:data.recordHash});
   // Throw, rather than returning false, to roll back the current pointer.
   if(changed.affected!==1)throw Error('Launch changed during promotion');
   await this.event(m,next);
   return revision;
  });
 }
 /** v9 planning-only publication; never promotes a preview to execution.
  * Atomic with revocation so a late planner cannot replace the proposal. */
 async publishPreview(id:string,version:number,proposalHash:string,now=Date.now()):Promise<string>{
  if(!Number.isSafeInteger(now)||!hex(proposalHash))throw Error('Invalid preview request');
  return this.db.transaction(async m=>{
   const row=await m.findOneBy(UnifiedLaunchEntity,{id});
   if(!row||row.version!==version)throw Error('Preview changed');
   const s=decode(row);
   if(s.executionAuthorized!==undefined||s.recoveryFrom||s.promotedRevisionHash||s.phase!=='PLAN_VALIDATED'||s.decision?.proposalHash!==proposalHash||!s.planRevisionHash||now<s.grant.issuedAt||now>=s.grant.expiresAt)throw Error('Preview not publishable');
   const staged=await this.plans.readInTransaction(m,s.grant.projectId,s.planRevisionHash);
   if(!staged||hash(staged)!==s.planRevisionHash||staged.phase!=='AWAITING_REVIEW'||staged.plan?.proposalHash!==proposalHash||staged.context.contextHash!==s.grant.contextHash)throw Error('Invalid staged preview');
   const revision=await this.current.publishPreviewPlanInTransaction(m,s.grant.projectId,s.projectVersion,staged);
   const next:UnifiedLaunchRecord={...s,version:s.version+1,phase:'STOPPED',bootstrapDigest:null,sessionDigest:null},data=encode(next);
   const changed=await m.update(UnifiedLaunchEntity,{id,version},{version:data.version,phase:data.phase,recordJson:data.recordJson,recordHash:data.recordHash});
   if(changed.affected!==1)throw Error('Preview changed during publication');
   await this.event(m,next);return revision;
  });
 }
 async compareAndSet(id:string,version:number,next:UnifiedLaunchRecord,planSnapshot?:PlannerState):Promise<boolean>{
  const data=encode(next);
  if(data.id!==id||data.version!==version+1)throw Error('Invalid launch transition version');
  return this.db.transaction(async m=>{
   const row=await m.findOneBy(UnifiedLaunchEntity,{id});
   if(!row||row.version!==version)return false;
   const old=decode(row);
   if(!isDeepStrictEqual(old.grant,next.grant)||old.bootstrapExpiresAt!==next.bootstrapExpiresAt||old.contextRevisionHash!==next.contextRevisionHash||old.projectVersion!==next.projectVersion||old.executionAuthorized!==next.executionAuthorized||old.promotedRevisionHash!==next.promotedRevisionHash||old.recoveryFrom!==next.recoveryFrom||
    !transitions[old.phase].includes(next.phase)||(old.phase==='WAITING_LINK'&&!terminal(next.phase)&&next.phase!==(old.recoveryFrom?'PLAN_VALIDATED':'LINKED'))||
    old.decision!==null&&!isDeepStrictEqual(old.decision,next.decision)||
    !(old.phase==='LINKED'&&next.phase==='PLAN_VALIDATED')&&!isDeepStrictEqual(old.decision,next.decision)||
    old.phase!=='WAITING_LINK'&&!terminal(next.phase)&&old.sessionDigest!==next.sessionDigest)throw Error('Invalid launch transition');
   if(!terminal(next.phase)&&(old.phase==='WAITING_LINK'||old.phase==='LINKED')){
    if(old.recoveryFrom)await this.assertRecovery(m,old);else await this.current.assertFreshLaunchInTransaction(m,old.grant.projectId,old.projectVersion);
   }
   if(old.phase==='LINKED'&&next.phase==='PLAN_VALIDATED'){
    const prepared=await this.plans.readInTransaction(m,old.grant.projectId,old.contextRevisionHash);
    if(!prepared||!planSnapshot||planSnapshot.phase!=='AWAITING_REVIEW'||planSnapshot.plan?.proposalHash!==next.decision?.proposalHash||
     !isDeepStrictEqual(planSnapshot.context,prepared.context)||planSnapshot.pstackRef!==prepared.pstackRef||planSnapshot.createdAt!==prepared.createdAt||
     hash(planSnapshot)!==next.planRevisionHash)throw Error('Invalid staged launch plan');
    const saved=await this.plans.saveSnapshotInTransaction(m,old.grant.projectId,planSnapshot);
    if(saved.revisionHash!==next.planRevisionHash)throw Error('Launch plan revision mismatch');
   }else if(planSnapshot!==undefined||old.planRevisionHash!==next.planRevisionHash)throw Error('Unexpected launch plan snapshot');
   const result=await m.update(UnifiedLaunchEntity,{id,version},{version:data.version,phase:data.phase,recordJson:data.recordJson,recordHash:data.recordHash});
   if(result.affected!==1){if(planSnapshot)throw Error('Launch changed during plan staging');return false;}
   await this.event(m,next);
   return true;
  });
 }
}
