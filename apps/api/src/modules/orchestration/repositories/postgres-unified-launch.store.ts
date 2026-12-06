import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager,In} from 'typeorm';
import type {UnifiedLaunchPhase} from '@agent/contracts';
import {exact} from '@agent/contracts/planning';
import {UnifiedLaunchEntity,UnifiedLaunchEventEntity} from '../entities/unified-launch.entity.js';
import {validateUnifiedScope} from '../domain/unified-launch-policy.js';
import type {UnifiedLaunchRecord,UnifiedLaunchStore} from '../services/unified-launch-lifecycle.js';

const hex=(v:unknown):boolean=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const terminal=(phase:UnifiedLaunchPhase)=>phase==='STOPPED'||phase==='EXPIRED';
const transitions:Record<UnifiedLaunchPhase,readonly UnifiedLaunchPhase[]>={
 WAITING_LINK:['LINKED','STOPPED','EXPIRED'],LINKED:['PLAN_VALIDATED','STOPPED','EXPIRED'],
 PLAN_VALIDATED:['RUNNING','STOPPED','EXPIRED'],RUNNING:['PAUSED','STOPPED','EXPIRED'],
 PAUSED:['PLAN_VALIDATED','STOPPED','EXPIRED'],STOPPED:[],EXPIRED:[]
};
function validate(s:UnifiedLaunchRecord){
 if(!exact(s,['grant','version','phase','bootstrapDigest','bootstrapExpiresAt','sessionDigest','decision'])||
 !Object.hasOwn(transitions,s.phase)||!Number.isSafeInteger(s.version)||s.version<0||
 !exact(s.grant,['schema','id','projectId','contextHash','edtSha','repository','baseBranch','baseSha','developmentBranch','workflowId','workflowPath','methodologyCommit','scope','issuedAt','expiresAt'])||
 s.grant.schema!==1||!Number.isSafeInteger(s.grant.issuedAt)||!Number.isSafeInteger(s.grant.expiresAt)||!Number.isSafeInteger(s.bootstrapExpiresAt)||s.bootstrapExpiresAt<=s.grant.issuedAt||s.bootstrapExpiresAt>s.grant.expiresAt)throw Error('Invalid unified launch record');
 validateUnifiedScope(s.grant.scope);
 if(s.phase==='WAITING_LINK'?(s.version!==0||!hex(s.bootstrapDigest)||s.sessionDigest!==null||s.decision!==null):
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
 constructor(@InjectDataSource() private readonly db:DataSource){}
 private event(m:EntityManager,s:UnifiedLaunchRecord){
  return m.insert(UnifiedLaunchEventEntity,{launchId:s.grant.id,version:s.version,phase:s.phase,proposalHash:s.decision?.proposalHash??null,at:new Date()});
 }
 async insert(s:UnifiedLaunchRecord):Promise<void>{
  if(s.phase!=='WAITING_LINK'||s.version!==0)throw Error('Invalid initial launch state');
  const data=encode(s);
  await this.db.transaction(async m=>{await m.insert(UnifiedLaunchEntity,data);await this.event(m,s)});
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
 async compareAndSet(id:string,version:number,next:UnifiedLaunchRecord):Promise<boolean>{
  const data=encode(next);
  if(data.id!==id||data.version!==version+1)throw Error('Invalid launch transition version');
  return this.db.transaction(async m=>{
   const row=await m.findOneBy(UnifiedLaunchEntity,{id});
   if(!row||row.version!==version)return false;
   const old=decode(row);
   if(!isDeepStrictEqual(old.grant,next.grant)||old.bootstrapExpiresAt!==next.bootstrapExpiresAt||
    !transitions[old.phase].includes(next.phase)||
    old.decision!==null&&!isDeepStrictEqual(old.decision,next.decision)||
    !(old.phase==='LINKED'&&next.phase==='PLAN_VALIDATED')&&!isDeepStrictEqual(old.decision,next.decision)||
    old.phase!=='WAITING_LINK'&&!terminal(next.phase)&&old.sessionDigest!==next.sessionDigest)throw Error('Invalid launch transition');
   const result=await m.update(UnifiedLaunchEntity,{id,version},{version:data.version,phase:data.phase,recordJson:data.recordJson,recordHash:data.recordHash});
   if(result.affected!==1)return false;
   await this.event(m,next);
   return true;
  });
 }
}
