import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager} from 'typeorm';
import {isSha,validLocalCdEvidence,type MultiExecutionSnapshot,type ScopedPlannedActivity} from '@agent/contracts';
import {MultiExecutionCurrentEntity,MultiExecutionSnapshotEntity} from '../entities/multi-execution.entity.js';
import {ProjectCurrentStateEntity} from '../../projects/entities/project-current-state.entity.js';
import {ExecutionCurrentStateEntity} from '../../orchestration/entities/execution-current-state.entity.js';
import {PlanSnapshotRepository} from '../../planning/repositories/plan-snapshot.repository.js';
import {activityBranch,initialMultiExecution,type MultiExecutionStore} from '../domain/execution-state.js';
import {beginRemote,confirmRemote,remoteKey,validateRemoteJournal,quarantinedNativeMerge} from '../domain/remote-journal.js';
import {validVerificationDeadline} from '../domain/timing.js';
import {scheduleMultiAgent} from '../domain/scheduler.js';

const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const hex=(s:string)=>/^[a-f0-9]{64}$/.test(s);
const uuid=(s:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
const exact=(v:object,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const active=new Set(['RESERVED','DEVELOPING','PR_OPEN','VERIFYING','INTEGRATING','RECONCILING']);
const eventKinds=['RESERVE','CLAIM','PR_OPEN','VERIFYING','INTEGRATING','RECONCILE','INTEGRATED','CANCEL','STOP','HUMAN_ACCEPTED','RESUME','REMOTE_INTENT','REMOTE_CONFIRMED','PROJECT_COMPLETED'];
const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
function check(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message)}
function encode(s:MultiExecutionSnapshot,revisionHash:string){
 check(exact(s,['schema','projectId','executionId','proposalHash','integrationSha','phase','version','maxConcurrent','records','leases','audit','integrations','remoteJournal','humanEvidence'])&&s.schema===3&&uuid(s.projectId)&&uuid(s.executionId)&&hex(s.proposalHash)&&hex(revisionHash)&&isSha(s.integrationSha)&&['RUNNING','STOPPED','RECONCILING','COMPLETED'].includes(s.phase)&&[1,2].includes(s.maxConcurrent),'Invalid multi-agent identity');
 check(Number.isSafeInteger(s.version)&&s.version>=0&&s.audit.length===s.version&&s.audit.every((e,i)=>e.version===i+1&&Number.isSafeInteger(e.at)&&e.at>=0&&e.at>=(s.audit[i-1]?.at??0)&&eventKinds.includes(e.action)&&Object.keys(e).every(k=>['version','at','action','activityId','leaseId','verificationDeadline'].includes(k))&&(e.verificationDeadline===undefined||e.action==='PR_OPEN'&&!!e.leaseId&&!!e.activityId&&validVerificationDeadline(e.at,e.verificationDeadline))),'Invalid audit sequence');
 check(s.leases.length<=s.maxConcurrent&&new Set(s.leases.map(l=>l.leaseId)).size===s.leases.length&&new Set(s.leases.map(l=>l.agentId)).size===s.leases.length&&new Set(s.leases.map(l=>l.activityId)).size===s.leases.length,'Invalid lease capacity');
 for(const l of s.leases){
  const r=s.records.find(x=>x.activityId===l.activityId);
  check(exact(l,['leaseId','activityId','agentId','attempt','baseSha','branch','expiresAt'])&&uuid(l.leaseId)&&!!l.agentId&&isSha(l.baseSha)&&l.branch===activityBranch(s.projectId,l.activityId,l.attempt)&&Number.isSafeInteger(l.expiresAt)&&l.expiresAt>0&&r&&active.has(r.phase)&&r.agentId===l.agentId&&r.attempt===l.attempt&&r.baseSha===l.baseSha&&r.branch===l.branch,'Invalid persisted lease');
 }
 for(const r of s.records)check(Object.keys(r).every(k=>['activityId','phase','agentId','attempt','baseSha','branch'].includes(k))&&(!active.has(r.phase)||s.leases.some(l=>l.activityId===r.activityId)),'Invalid persisted record');
 check(s.phase==='RUNNING'||s.records.every(r=>!active.has(r.phase)||r.phase==='RECONCILING'),'Unfenced stopped execution');
 const seen=new Set<string>();let last:string|undefined;
 for(const e of s.integrations){
  check(exact(e,['activityId','leaseId','attempt','prNumber','integrationBase','activityHead','candidateSha','ciRunId','localCd','integratedAt',...(e.nativeMerge===undefined?[]:['nativeMerge'])])&&!seen.has(e.activityId)&&uuid(e.leaseId)&&Number.isSafeInteger(e.attempt)&&e.attempt>0&&Number.isSafeInteger(e.prNumber)&&e.prNumber>0&&isSha(e.integrationBase)&&isSha(e.activityHead)&&isSha(e.candidateSha)&&(!last||e.integrationBase===last)&&validLocalCdEvidence(e.localCd)&&e.localCd.status==='PASS'&&e.localCd.commit===e.candidateSha&&e.localCd.runId===e.ciRunId&&Number.isSafeInteger(e.integratedAt)&&s.records.some(r=>r.activityId===e.activityId&&r.phase==='INTEGRATED'&&r.attempt===e.attempt),'Invalid integration evidence');
  const key=remoteKey(e.nativeMerge?'NATIVE_MERGE':'PROMOTION',e.leaseId);
  const intent=s.remoteJournal.find(x=>x.state==='INTENT'&&x.operation.key===key),confirmation=s.remoteJournal.find(x=>x.state==='CONFIRMED'&&x.key===key);
  check(intent?.state==='INTENT'&&confirmation?.state==='CONFIRMED'&&intent.operation.activityId===e.activityId&&intent.operation.prNumber===e.prNumber&&intent.operation.baseSha===e.integrationBase&&intent.operation.headSha===e.activityHead&&confirmation.result.sha===e.candidateSha&&(e.nativeMerge?exact(e.nativeMerge,['preCandidateSha','treeSha'])&&isSha(e.nativeMerge.preCandidateSha)&&isSha(e.nativeMerge.treeSha)&&intent.operation.candidateSha===e.nativeMerge.preCandidateSha&&intent.operation.candidateTreeSha===e.nativeMerge.treeSha&&intent.operation.ciRunId!==e.ciRunId&&intent.operation.localCd?.jobId!==e.localCd.jobId:intent.operation.candidateSha===e.candidateSha&&intent.operation.ciRunId===e.ciRunId&&isDeepStrictEqual(intent.operation.localCd,e.localCd)),'Missing durable promotion observation');
  seen.add(e.activityId);last=e.candidateSha;
 }
 check(s.records.every(r=>r.phase!=='INTEGRATED'||seen.has(r.activityId))&&(!last||s.integrationSha===last),'Missing integration evidence');
 const humanIds=new Set<string>();
 for(const e of s.humanEvidence){
  check(exact(e,['activityId','evidence','at'])&&!humanIds.has(e.activityId)&&typeof e.evidence==='string'&&e.evidence.trim()===e.evidence&&e.evidence.length>=1&&e.evidence.length<=2000&&Number.isSafeInteger(e.at)&&s.records.some(r=>r.activityId===e.activityId&&r.phase==='HUMAN_ACCEPTED')&&s.audit.some(a=>a.action==='HUMAN_ACCEPTED'&&a.activityId===e.activityId&&a.at===e.at),'Invalid human evidence');
  humanIds.add(e.activityId);
 }
 check(s.records.every(r=>r.phase!=='HUMAN_ACCEPTED'||humanIds.has(r.activityId)),'Missing human evidence');
 validateRemoteJournal(s);
 check(!quarantinedNativeMerge(s)||s.phase!=='COMPLETED','Unverified native merge in completed execution');
 const stateJson=JSON.stringify(s);check(Buffer.byteLength(stateJson)<=1048576,'Multi-agent snapshot too large');
 return {projectId:s.projectId,version:s.version,executionId:s.executionId,revisionHash,stateJson,snapshotHash:digest(stateJson)};
}
function decode(row:MultiExecutionSnapshotEntity){
 check(digest(row.stateJson)===row.snapshotHash,'Multi-agent snapshot digest mismatch');
 const s=JSON.parse(row.stateJson) as MultiExecutionSnapshot;const data=encode(s,row.revisionHash);
 check(data.projectId===row.projectId&&data.version===row.version&&data.executionId===row.executionId,'Multi-agent metadata mismatch');return s;
}
@Injectable()
export class PostgresMultiExecutionStore implements MultiExecutionStore{
 constructor(@InjectDataSource() private readonly db:DataSource,private readonly plans:PlanSnapshotRepository){}
 private async lock(m:EntityManager,id:string){
  await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['acc-current:'+id]);
 }
 private async current(m:EntityManager,id:string){
  const p=await m.findOneBy(MultiExecutionCurrentEntity,{projectId:id});
  if(!p)return null;
  const row=await m.findOneByOrFail(MultiExecutionSnapshotEntity,{projectId:id,version:p.version});
  return {row,state:decode(row)};
 }
 private async assertPlan(m:EntityManager,s:MultiExecutionSnapshot,revisionHash:string){
  const current=await m.findOneBy(ProjectCurrentStateEntity,{projectId:s.projectId});
  check(current?.planRevisionHash===revisionHash,'Reviewed project revision changed');
  const plan=await this.plans.readInTransaction(m,s.projectId,revisionHash);
  check(plan?.phase==='PLAN_REVIEWED'&&plan.context.schema===2&&plan.plan?.proposalHash===s.proposalHash,'Reviewed plan required');
  const activities=plan.plan.activities.map(a=>{check('paths' in a,'Scoped plan required');return a as ScopedPlannedActivity});
  // Synthetic slots here validate stored locks only; never authorize a provider.
  const schedule=scheduleMultiAgent({activities,order:plan.plan.order,records:s.records,maxConcurrent:s.maxConcurrent,agents:s.leases.map(l=>({id:l.agentId,provider:'chatgpt',state:'UNAVAILABLE',capabilities:caps}))});
  check(s.phase!=='COMPLETED'||schedule.completed&&!s.leases.length,'Incomplete terminal state');
  check((s.integrations[0]?.integrationBase??s.integrationSha)===plan.context.repository.sha,'Initial integration base mismatch');
  return plan;
 }
 async initialize(s:MultiExecutionSnapshot,revisionHash:string,expectedProjectVersion?:number):Promise<boolean>{
  const data=encode(s,revisionHash);
  check(isDeepStrictEqual(s,initialMultiExecution(s.projectId,s.executionId,s.proposalHash,s.integrationSha,s.maxConcurrent)),'Initial state required');
  return this.db.transaction(async m=>{
   await this.lock(m,s.projectId);
   if(await this.current(m,s.projectId))return false;
   check(!await m.existsBy(ExecutionCurrentStateEntity,{projectId:s.projectId}),'Historical runner exists');
   if(expectedProjectVersion!==undefined){
    const current=await m.findOneBy(ProjectCurrentStateEntity,{projectId:s.projectId});
    check(current?.version===expectedProjectVersion,'Project version changed');
   }
   await this.assertPlan(m,s,revisionHash);
   await m.insert(MultiExecutionSnapshotEntity,data);
   await m.insert(MultiExecutionCurrentEntity,{projectId:s.projectId,version:0});return true;
  });
 }
 async read(projectId:string){
  return this.db.transaction('REPEATABLE READ',async m=>(await this.current(m,projectId))?.state??null);
 }
 async compareAndSwap(previous:MultiExecutionSnapshot,next:MultiExecutionSnapshot):Promise<boolean>{
  check(next.projectId===previous.projectId&&next.executionId===previous.executionId&&next.proposalHash===previous.proposalHash&&next.maxConcurrent===previous.maxConcurrent&&next.version>previous.version&&next.version<=previous.version+2,'Invalid multi-agent transition identity');
  check(isDeepStrictEqual(next.audit.slice(0,previous.audit.length),previous.audit)&&isDeepStrictEqual(next.integrations.slice(0,previous.integrations.length),previous.integrations)&&isDeepStrictEqual(next.remoteJournal.slice(0,previous.remoteJournal.length),previous.remoteJournal)&&isDeepStrictEqual(next.humanEvidence.slice(0,previous.humanEvidence.length),previous.humanEvidence),'Historical evidence changed');
  // One transition, or an atomic reservation of two independent activities.
  const events=next.audit.slice(previous.audit.length);
  check(events.length===next.version-previous.version&&(events.length===1||events.every(e=>e.action==='RESERVE')),'Invalid transition batch');
  for(const event of events)if(event.verificationDeadline!==undefined){
   const l=previous.leases.find(x=>x.leaseId===event.leaseId&&x.activityId===event.activityId);
   check(l&&event.action==='PR_OPEN'&&validVerificationDeadline(event.at,event.verificationDeadline)&&event.at<l.expiresAt&&previous.records.some(r=>r.activityId===l.activityId&&r.phase==='DEVELOPING')&&next.records.some(r=>r.activityId===l.activityId&&r.phase==='PR_OPEN')&&isDeepStrictEqual(previous.leases,next.leases)&&previous.remoteJournal.some(e=>e.state==='CONFIRMED'&&e.key===remoteKey('PR_OPEN',l.leaseId)),'Invalid durable verification window');
  }
  check(next.integrations.length===previous.integrations.length+events.filter(e=>e.action==='INTEGRATED').length,'Invalid integration evidence append');
  check(next.humanEvidence.length===previous.humanEvidence.length+events.filter(e=>e.action==='HUMAN_ACCEPTED').length,'Invalid human evidence append');
  const remote=next.remoteJournal.slice(previous.remoteJournal.length),remoteEvents=events.filter(e=>e.action==='REMOTE_INTENT'||e.action==='REMOTE_CONFIRMED');
  check(remote.length===remoteEvents.length&&remote.length<=1,'Invalid remote journal append');
  if(remote.length){
   const entry=remote[0],replayed=entry.state==='INTENT'?beginRemote(previous,entry.operation,entry.at):confirmRemote(previous,entry.key,entry.result,entry.at);
   check(isDeepStrictEqual(replayed,next),'Remote journal transition changed unrelated state');
  }
  check(events.some(e=>e.action==='INTEGRATED')||next.integrationSha===previous.integrationSha,'Unexpected integration SHA change');
  return this.db.transaction(async m=>{
   await this.lock(m,previous.projectId);
   const old=await this.current(m,previous.projectId);
   if(!old||!isDeepStrictEqual(old.state,previous))return false;
   const data=encode(next,old.row.revisionHash);
   await this.assertPlan(m,next,old.row.revisionHash);
   await m.insert(MultiExecutionSnapshotEntity,data);
   const changed=await m.update(MultiExecutionCurrentEntity,{projectId:next.projectId,version:previous.version},{version:next.version});
   check(changed.affected===1,'Concurrent multi-agent transition');return true;
  });
 }
}
