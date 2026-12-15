import {isAbsolute} from 'node:path';
import {createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {isRepository,isSha,validLocalCdReport,type LocalCdCandidate,type LocalCdJob,type LocalCdEvidence,type LocalCdGateResult} from '@agent/contracts';
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const digest=(v:string)=>createHash('sha256').update(v).digest();
const uuid=(v:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
type Binding={repository:string;key:Buffer;lastSeen:number;workspace?:string;leaseId?:string};
type Work={job:LocalCdJob;claimed:boolean;evidence?:LocalCdEvidence};
export interface LocalCdGate {check(candidate:LocalCdCandidate):LocalCdGateResult;cancel(projectId:string):void}
// One local connector, one job. Credentials and leases are runtime-only.
// Durable result evidence belongs to the general runner's existing snapshot.
type ProgressBatch={events:{seq:number;at:number;message:string}[];cursor:number};
export function createLocalCd(now=Date.now,readProgress?:(leaseId:string,repository:string,after:number)=>Promise<ProgressBatch>){
 let binding:Binding|undefined,work:Work|undefined,closed=false;
 function connected(){return !!binding&&now()-binding.lastSeen<=30000}
 function authenticate(key:unknown){
  if(closed||!binding||!hex(key)||!timingSafeEqual(digest(key),binding.key))throw Error('Connector unavailable');
  return binding;
 }
 function pair(repository:unknown,workspace?:unknown){
  if(closed||typeof repository!=='string'||!isRepository(repository)||work)throw Error('Connector unavailable');
  if(workspace!==undefined&&(typeof workspace!=='string'||!isAbsolute(workspace)||workspace.length>1000||/[\x00-\x1f]/.test(workspace)))throw Error('Invalid local workspace');
  const key=randomBytes(32).toString('hex');
  binding={repository,key:digest(key),lastSeen:now(),...(typeof workspace==='string'?{workspace,leaseId:randomUUID()}:{})};return {key,repository};
 }
 function assertReady(repository:unknown){
  if(closed||!binding||!connected()||binding.repository!==repository||binding.workspace!==undefined||work)throw Error('Conecta ACC Connector a este repositorio antes de Play.');
 }
 function claudeBinding(repository:unknown){if(closed||!binding||!connected()||binding.repository!==repository||!binding.workspace||!binding.leaseId||work)throw Error('Conecta el proyecto local en ACC Connector (Claude Code) antes de Play');return {workspace:binding.workspace,leaseId:binding.leaseId};}
 function check(c:LocalCdCandidate):LocalCdGateResult{
  if(closed||!binding||binding.repository!==c.repository||binding.workspace!==undefined||!connected()||now()>=c.expiresAt)return {phase:'UNAVAILABLE'};
  if(!isRepository(c.repository)||!uuid(c.projectId)||!uuid(c.executionId)||!hex(c.proposalHash)||!c.activityId||c.branch!=='experiment/project-'+c.projectId||!isSha(c.commit)||!/^\d+$/.test(c.runId))return {phase:'UNAVAILABLE'};
  if(!work){work={job:{...c,jobId:randomUUID(),profile:'npm-build-test'},claimed:false};}
  const j=work.job;
  if(j.projectId!==c.projectId||j.executionId!==c.executionId||j.proposalHash!==c.proposalHash||j.activityId!==c.activityId||j.repository!==c.repository||j.branch!==c.branch||j.commit!==c.commit||j.runId!==c.runId||j.expiresAt!==c.expiresAt)return {phase:'UNAVAILABLE'};
  return work.evidence?{phase:work.evidence.status,evidence:structuredClone(work.evidence)}:{phase:'PENDING'};
 }
 function poll(key:unknown){
  const b=authenticate(key);b.lastSeen=now();
  if(work&&now()>=work.job.expiresAt){work=undefined;}
  if(!work||work.job.repository!==b.repository||work.evidence)return {activeJobId:null,job:null};
  if(work.claimed)return {activeJobId:work.job.jobId,job:null};
  work.claimed=true;return {activeJobId:work.job.jobId,job:structuredClone(work.job)};
 }
 async function progress(key:unknown,after:unknown):Promise<ProgressBatch>{
  const b=authenticate(key);if(!b.workspace||!b.leaseId||!connected()||typeof after!=='number'||!Number.isSafeInteger(after)||after<0)throw Error('Claude progress unavailable');
  const batch=readProgress?await readProgress(b.leaseId,b.repository,after):{events:[],cursor:after};
  if(authenticate(key)!==b||!connected())throw Error('Claude progress revoked');
  if(!batch||!Array.isArray(batch.events)||batch.events.length>100||!Number.isSafeInteger(batch.cursor)||batch.cursor<after||batch.events.some((e,i)=>!e||!Number.isSafeInteger(e.seq)||e.seq<=(i?batch.events[i-1].seq:after)||!Number.isSafeInteger(e.at)||typeof e.message!=='string'||e.message.length>400||/[\x00-\x1f\x7f]/.test(e.message))||batch.cursor!==(batch.events.at(-1)?.seq??after))throw Error('Invalid progress batch');
  return batch;
 }
 function report(key:unknown,value:unknown){
  const b=authenticate(key);
  if(!work||!work.claimed||work.evidence||now()>=work.job.expiresAt||work.job.repository!==b.repository||!validLocalCdReport(value)||value.jobId!==work.job.jobId||value.commit!==work.job.commit)throw Error('Result unavailable');
  b.lastSeen=now();work.evidence={...structuredClone(value),runId:work.job.runId,profile:work.job.profile,at:new Date(now()).toISOString()};
  return {received:true};
 }
 function cancel(projectId:string){if(work?.job.projectId===projectId)work=undefined}
 function disconnect(key:unknown){authenticate(key);binding=undefined;work=undefined;return {disconnected:true}}
 function status(){return {connected:!closed&&connected(),repository:binding?.repository??null,busy:!!work&&!work.evidence,...(binding?.workspace?{mode:'CLAUDE' as const}:{})};}
 function close(){closed=true;binding=undefined;work=undefined}
 return {pair,assertReady,claudeBinding,check,poll,progress,report,cancel,disconnect,status,close};
}
