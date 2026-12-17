import type {DataSource} from 'typeorm';
import {createOperationalKnowledgeRepository} from './operational-knowledge.repository.js';
import {observeKnowledge} from '@agent/contracts';
import {unifiedId,claudeUsagePrefix,claudeEfficiencyPrefix,activityTimeStart,activityTimeEndPrefix,activityTimeStageStart,activityTimeStageEndPrefix,parseClaudeUsage,summarizeClaudeUsage,summarizeActivityTime} from '@agent/contracts';
export interface ActivityLogEvent {seq:number;at:number;message:string;activityId:string|null}
export interface ActivityLogBatch {events:ActivityLogEvent[];cursor:number}
export interface ActivityLogRow extends ActivityLogEvent {id:number;launchId:string}
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const integer=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=2147483647;
export function parseActivityLogBatch(value:unknown,after:number):ActivityLogBatch{
 const v=record(value);
 if(!integer(after)||!Array.isArray(v.events)||v.events.length>100||!integer(v.cursor)||v.cursor<after)throw Error('Invalid activity log batch');
 let cursor=after;
 const events=v.events.map(raw=>{const e=record(raw);
  if(Object.keys(e).length!==4||!integer(e.seq,1)||e.seq<=cursor||typeof e.at!=='number'||!Number.isSafeInteger(e.at)||e.at<0||e.at>Date.now()+60000||typeof e.message!=='string'||e.message.length>400||!/^\[(?:ACC|Claude|Pstack|CI local|TDD|Git)\] /.test(e.message)||/[\x00-\x1f\x7f]/.test(e.message)||!(e.activityId===null||typeof e.activityId==='string'&&e.activityId.length>0&&e.activityId.length<=300&&!/[\x00-\x1f]/.test(e.activityId)))throw Error('Invalid activity log event');
  if(e.message.startsWith(claudeUsagePrefix)){const sample=parseClaudeUsage(e.message);if(!sample||(sample.phase==='plan')!==(e.activityId===null))throw Error('Invalid Claude usage event')}
  cursor=e.seq;return {seq:e.seq,at:e.at,message:e.message,activityId:e.activityId};
 });
 if(cursor!==v.cursor)throw Error('Invalid activity log cursor');
 return {events,cursor};
}
export function createActivityLogRepository(db:DataSource){
 const o=db.options;if(o.type!=='postgres')throw Error('PostgreSQL required');const schema=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw Error('Invalid schema');
 const s='"'+schema+'"',knowledge=createOperationalKnowledgeRepository(db);
 async function append(launchId:string,projectId:string,events:ActivityLogEvent[]){
  if(!unifiedId(launchId)||!unifiedId(projectId)||events.length>100)throw Error('Invalid log scope');
  if(!events.length)return;
  const verified=parseActivityLogBatch({events,cursor:events.at(-1)!.seq},events[0].seq-1);
  await db.transaction(async m=>{
   if(verified.events.some(e=>observeKnowledge(e.message)))await knowledge.seed(m);
   for(const e of verified.events){
    const inserted=await m.query('INSERT INTO '+s+'.acc_activity_log(launch_id,project_id,activity_id,seq,at,message) SELECT $1,$2,$3,$4,$5,$6 FROM '+s+'.acc_unified_launches WHERE id=$1 AND project_id=$2 ON CONFLICT(launch_id,seq) DO NOTHING RETURNING id',[launchId,projectId,e.activityId,e.seq,new Date(e.at),e.message]) as {id:number}[];
    let logId=inserted[0]?.id;
    if(!inserted.length){const rows=await m.query('SELECT id FROM '+s+'.acc_activity_log WHERE launch_id=$1 AND project_id=$2 AND seq=$3 AND activity_id IS NOT DISTINCT FROM $4 AND at=$5 AND message=$6',[launchId,projectId,e.seq,e.activityId,new Date(e.at),e.message]) as {id:number}[];if(rows.length!==1)throw Error('Activity log scope or event mismatch');logId=rows[0].id}
    if(observeKnowledge(e.message))await knowledge.record(m,logId,e.message);
   }
  });
 }
 async function read(projectId:string,activityId:string|null,after:number){
  if(!unifiedId(projectId)||!(activityId===null||typeof activityId==='string'&&activityId.length>0&&activityId.length<=300&&!/[\x00-\x1f]/.test(activityId))||!integer(after))throw Error('Invalid log scope');
  const rows=await db.query('SELECT id,launch_id AS "launchId",activity_id AS "activityId",seq,at,message FROM '+s+'.acc_activity_log WHERE project_id=$1 AND activity_id IS NOT DISTINCT FROM $2 AND id>$3 ORDER BY id LIMIT 200',[projectId,activityId,after]) as (Omit<ActivityLogRow,'at'>&{at:Date})[];
  const events=rows.map(r=>({...r,at:r.at.getTime()}));
  return {events,cursor:events.at(-1)?.id??after};
 }
 async function readDevelopment(projectId:string,launchId:string|undefined,after:number){
  if(!unifiedId(projectId)||launchId!==undefined&&!unifiedId(launchId)||!integer(after))throw Error('Invalid log scope');
  const rows=await db.query('SELECT id,launch_id AS "launchId",activity_id AS "activityId",seq,at,message FROM '+s+'.acc_activity_log WHERE project_id=$1 AND activity_id IS NOT NULL AND launch_id=COALESCE($2::uuid,(SELECT launch_id FROM '+s+'.acc_activity_log WHERE project_id=$1 AND activity_id IS NOT NULL ORDER BY id DESC LIMIT 1)) AND id>$3 ORDER BY id LIMIT 200',[projectId,launchId??null,after]) as (Omit<ActivityLogRow,'at'>&{at:Date})[];
  const events=rows.map(r=>({...r,at:r.at.getTime()}));return {events,cursor:events.at(-1)?.id??after};
 }
 async function usage(projectId:string){
  if(!unifiedId(projectId))throw Error('Invalid log scope');
  const rows=await db.query('SELECT activity_id AS "activityId",message FROM '+s+'.acc_activity_log WHERE project_id=$1 AND message LIKE $2 ORDER BY id LIMIT 10001',[projectId,claudeUsagePrefix+'%']) as {activityId:string|null;message:string}[];
  const detail=await db.query('SELECT activity_id AS "activityId",message FROM '+s+'.acc_activity_log WHERE project_id=$1 AND (message LIKE $2 OR message LIKE $3 OR message LIKE $4 OR message LIKE $5) ORDER BY id LIMIT 10001',[projectId,'[ACC] Agente __ | USAGE | '+claudeUsagePrefix+'%',claudeEfficiencyPrefix+'%','[ACC] ACC-EFF-001 · %','[ACC] ACC-EFF-003 · Reparación detenida sin progreso · %']) as {activityId:string|null;message:string}[];
  const time=await db.query('SELECT activity_id AS "activityId",launch_id AS "launchId",at,message FROM '+s+'.acc_activity_log WHERE project_id=$1 AND activity_id IS NOT NULL AND (message=$2 OR message LIKE $3 OR message LIKE $4 OR message LIKE $5 OR message LIKE $6 OR message LIKE $7 OR message=$8 OR message LIKE $9) ORDER BY id LIMIT 10001',[projectId,activityTimeStart,activityTimeEndPrefix+'%','[ACC] Actividad % · desarrollo autorizado','[Git] Push completado · %','[ACC] Commit % publicado; esperando verificación','[ACC] Detenido en local implementation and validation · %',activityTimeStageStart,activityTimeStageEndPrefix+'%']) as {activityId:string;launchId:string;at:Date;message:string}[];
  return {...summarizeClaudeUsage([...rows.slice(0,10000),...detail.slice(0,10000)],rows.length>10000||detail.length>10000),learning:await knowledge.summary(projectId),timing:summarizeActivityTime(time.slice(0,10000).map(row=>({...row,at:row.at.getTime()}))),timingTruncated:time.length>10000};
 }
 return {append,read,readDevelopment,usage,initializeKnowledge:knowledge.initialize};
}
// The API collects independently of either UI. Telemetry never grants or
// advances work. Serialize drains and retain cursor only after durable insert.
export function createActivityLogCollector(read:(launchId:string,after:number)=>Promise<unknown>,append:(launchId:string,projectId:string,events:ActivityLogEvent[])=>Promise<void>,warn:()=>void=()=>console.warn('Claude activity log temporarily unavailable')){
 let scope:{launchId:string;projectId:string;cursor:number}|undefined,pending:Promise<void>|undefined,failed=false;
 async function drain(){
  if(pending)return pending;
  const current=scope;if(!current)return;
  pending=(async()=>{try{for(let i=0;i<10;i++){
   const batch=parseActivityLogBatch(await read(current.launchId,current.cursor),current.cursor);
   if(batch.events.length&&current.cursor&&batch.events[0].seq>current.cursor+1)warn();
   await append(current.launchId,current.projectId,batch.events);
   current.cursor=batch.cursor;if(batch.events.length<100)break;
  }failed=false}catch{if(!failed){failed=true;warn()}}})().finally(()=>{pending=undefined});
  return pending;
 }
 async function start(launchId:string,projectId:string){await drain();scope={launchId,projectId,cursor:0};failed=false}
 return {start,drain};
}
