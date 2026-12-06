import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import type {PlanningContext,UnifiedLaunchGrant,UnifiedLaunchDecision,UnifiedLaunchPhase,UnifiedLaunchStatus} from '@agent/contracts';
import {issueUnifiedGrant,evaluateUnifiedProposal} from '../domain/unified-launch-policy.js';

export interface UnifiedLaunchRecord {
 grant:UnifiedLaunchGrant;
 version:number;
 phase:UnifiedLaunchPhase;
 bootstrapDigest:string|null;
 bootstrapExpiresAt:number;
 sessionDigest:string|null;
 decision:UnifiedLaunchDecision|null;
}
export interface UnifiedLaunchStore {
 // A real adapter must enforce one active grant across the runner's global
 // execution boundary, and compare version and identity atomically.
 insert(record:UnifiedLaunchRecord):Promise<void>;
 read(id:string):Promise<UnifiedLaunchRecord|null>;
 compareAndSet(id:string,version:number,next:UnifiedLaunchRecord):Promise<boolean>;
}
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const secret=()=>randomBytes(32).toString('hex');
const hex=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const matches=(value:unknown,stored:string|null)=>hex(value)&&hex(stored)&&timingSafeEqual(Buffer.from(digest(value),'hex'),Buffer.from(stored,'hex'));
const unavailable=():never=>{throw Error('Sesión no disponible o vencida')};
const status=(s:UnifiedLaunchRecord):UnifiedLaunchStatus=>({launchId:s.grant.id,projectId:s.grant.projectId,phase:s.phase,version:s.version,expiresAt:s.grant.expiresAt,proposalHash:s.decision?.proposalHash??null});
const terminal=(s:UnifiedLaunchRecord)=>s.phase==='STOPPED'||s.phase==='EXPIRED';

// Internal service only. Callers must authenticate the local operator for
// issue/stop and authorize panel controls separately. Never expose digests,
// raw records, or session credentials to model-visible tool content.
export function createUnifiedLaunchLifecycle(store:UnifiedLaunchStore,now=Date.now){
 async function load(id:string){
  const s=await store.read(id);
  if(!s||s.grant.id!==id)return unavailable();
  return s;
 }
 async function change(s:UnifiedLaunchRecord,patch:Partial<Pick<UnifiedLaunchRecord,'phase'|'bootstrapDigest'|'sessionDigest'|'decision'>>){
  const next={...s,...patch,version:s.version+1};
  if(!await store.compareAndSet(s.grant.id,s.version,next))throw Error('El estado cambió; consulta antes de continuar');
  return next;
 }
 async function live(id:string){
  const s=await load(id);
  if(terminal(s)||now()>=s.grant.expiresAt||now()<s.grant.issuedAt)return unavailable();
  return s;
 }
 async function issue(context:PlanningContext,scope:unknown){
  const grant=issueUnifiedGrant(context,scope,now()),bootstrap=secret();
  const s:UnifiedLaunchRecord={grant,version:0,phase:'WAITING_LINK',bootstrapDigest:digest(bootstrap),bootstrapExpiresAt:Math.min(grant.expiresAt,grant.issuedAt+600000),sessionDigest:null,decision:null};
  await store.insert(s);
  return {status:status(s),bootstrap};
 }
 async function link(id:string,bootstrap:unknown){
  const s=await live(id);
  if(s.phase!=='WAITING_LINK'||now()>=s.bootstrapExpiresAt||!matches(bootstrap,s.bootstrapDigest))return unavailable();
  const session=secret();
  const next=await change(s,{phase:'LINKED',bootstrapDigest:null,sessionDigest:digest(session)});
  return {status:status(next),session};
 }
 async function authorize(id:string,session:unknown){
  const s=await live(id);
  if(!matches(session,s.sessionDigest))return unavailable();
  return s;
 }
 async function registerPlan(id:string,session:unknown,context:PlanningContext,proposal:unknown){
  const s=await authorize(id,session);
  if(s.phase!=='LINKED')return unavailable();
  const {plan,decision}=evaluateUnifiedProposal(s.grant,context,proposal,now());
  const next=await change(s,{phase:'PLAN_VALIDATED',decision});
  return {status:status(next),plan};
 }
 // A validated plan is not proof that the runner was started. This operation
 // will be called only by the backend coordinator after checking durable
 // reviewed revision, live configuration, runner fencing and session binding.
 async function markRunning(id:string,proposalHash:string){
  const s=await live(id);
  if(s.phase!=='PLAN_VALIDATED'||s.decision?.proposalHash!==proposalHash)return unavailable();
  return status(await change(s,{phase:'RUNNING'}));
 }
 async function pause(id:string,session:unknown){
  const s=await authorize(id,session);
  if(s.phase!=='RUNNING')return unavailable();
  return status(await change(s,{phase:'PAUSED'}));
 }
 // Resume does not dispatch. It returns to the pre-dispatch phase so the
 // coordinator must reconcile outstanding commits and revalidate fences.
 async function resume(id:string,session:unknown){
  const s=await authorize(id,session);
  if(s.phase!=='PAUSED'||!s.decision)return unavailable();
  return status(await change(s,{phase:'PLAN_VALIDATED'}));
 }
 async function stop(id:string){
  const s=await load(id);
  if(terminal(s))return status(s);
  return status(await change(s,{phase:'STOPPED',bootstrapDigest:null,sessionDigest:null}));
 }
 async function expire(id:string){
  const s=await load(id);
  if(terminal(s))return status(s);
  if(now()<s.grant.expiresAt&&!(s.phase==='WAITING_LINK'&&now()>=s.bootstrapExpiresAt))return status(s);
  return status(await change(s,{phase:'EXPIRED',bootstrapDigest:null,sessionDigest:null}));
 }
 async function get(id:string){return status(await load(id))}
 async function panelStatus(id:string,session:unknown){return status(await authorize(id,session))}
 return {issue,link,registerPlan,markRunning,pause,resume,stop,expire,get,panelStatus};
}
