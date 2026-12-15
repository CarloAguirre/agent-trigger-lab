import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import type {UnifiedLaunchGrant,UnifiedLaunchDecision,UnifiedLaunchPhase,UnifiedLaunchStatus,PlannerState,ExecutionProfile} from '@agent/contracts';
import {validExecutionProfile} from '@agent/contracts';
import {hash,exact} from '@agent/contracts/planning';
import {issueUnifiedGrant,evaluateUnifiedProposal} from '../domain/unified-launch-policy.js';

export interface UnifiedLaunchRecord {
 grant:UnifiedLaunchGrant;
 version:number;
 phase:UnifiedLaunchPhase;
 bootstrapDigest:string|null;
 bootstrapExpiresAt:number;
 sessionDigest:string|null;
 decision:UnifiedLaunchDecision|null;
 projectVersion:number;
 contextRevisionHash:string;
 planRevisionHash:string|null;
 // Absent on every existing preview grant. Only a new local execution-mode
 // Play may set this immutable flag; never infer authority from validation.
 executionAuthorized?:true;
 profile?:ExecutionProfile;
 promotedRevisionHash?:string;
 recoveryFrom?:string;
}
export interface UnifiedLaunchStore {
 // A real adapter must enforce one active grant across the runner's global
 // execution boundary, and compare version and identity atomically.
 insert(record:UnifiedLaunchRecord,prepared:PlannerState):Promise<void>;
 insertRecovery?(record:UnifiedLaunchRecord):Promise<void>;
 readPlanning(projectId:string,revisionHash:string):Promise<PlannerState|null>;
 read(id:string):Promise<UnifiedLaunchRecord|null>;
 compareAndSet(id:string,version:number,next:UnifiedLaunchRecord,planSnapshot?:PlannerState):Promise<boolean>;
}
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const secret=()=>randomBytes(32).toString('hex');
const hex=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const matches=(value:unknown,stored:string|null)=>hex(value)&&hex(stored)&&timingSafeEqual(Buffer.from(digest(value),'hex'),Buffer.from(stored,'hex'));
const unavailable=():never=>{throw Error('Sesión no disponible o vencida')};
const status=(s:UnifiedLaunchRecord):UnifiedLaunchStatus=>({launchId:s.grant.id,projectId:s.grant.projectId,phase:s.phase,version:s.version,expiresAt:s.grant.expiresAt,proposalHash:s.decision?.proposalHash??null,...(s.profile?{profile:s.profile}:{})});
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
 async function change(s:UnifiedLaunchRecord,patch:Partial<Pick<UnifiedLaunchRecord,'phase'|'bootstrapDigest'|'sessionDigest'|'decision'|'planRevisionHash'>>,planSnapshot?:PlannerState){
  const next={...s,...patch,version:s.version+1};
  if(!terminal(next)&&(now()>=s.grant.expiresAt||now()<s.grant.issuedAt||s.phase==='WAITING_LINK'&&now()>=s.bootstrapExpiresAt))return unavailable();
  if(!await store.compareAndSet(s.grant.id,s.version,next,planSnapshot))throw Error('El estado cambió; consulta antes de continuar');
  return next;
 }
 async function live(id:string){
  const s=await load(id);
  if(terminal(s)||now()>=s.grant.expiresAt||now()<s.grant.issuedAt)return unavailable();
  return s;
 }
 async function issue(prepared:PlannerState,scope:unknown,projectVersion:number,executionAuthorized=false,profile?:ExecutionProfile){
  if(profile&&(!executionAuthorized||!validExecutionProfile(profile)))throw Error('Perfil de ejecución inválido');
  if(!Number.isSafeInteger(projectVersion)||projectVersion<0)throw Error('Versión de proyecto inválida');
  if(!exact(prepared,['phase','context','pstackRef','createdAt'])||prepared.phase!=='CONTEXT_READY'||typeof prepared.pstackRef!=='string'||!prepared.pstackRef||typeof prepared.createdAt!=='string'||!Number.isFinite(Date.parse(prepared.createdAt))||new Date(prepared.createdAt).toISOString()!==prepared.createdAt)throw Error('Contexto de lanzamiento no preparado');
  const grant=issueUnifiedGrant(prepared.context,scope,now()),bootstrap=secret();
  const s:UnifiedLaunchRecord={grant,version:0,phase:'WAITING_LINK',bootstrapDigest:digest(bootstrap),bootstrapExpiresAt:Math.min(grant.expiresAt,grant.issuedAt+600000),sessionDigest:null,decision:null,projectVersion,contextRevisionHash:hash(prepared),planRevisionHash:null,...(executionAuthorized===true?{executionAuthorized:true as const}:{}),...(profile?{profile:structuredClone(profile)}:{})};
  await store.insert(s,prepared);
  return {status:status(s),bootstrap};
 }
 async function issueRecovery(previous:UnifiedLaunchRecord,reviewed:PlannerState,currentVersion:number){
  if(!store.insertRecovery||!terminal(previous)||previous.executionAuthorized!==true||!previous.promotedRevisionHash||!previous.planRevisionHash||!previous.decision||currentVersion!==previous.projectVersion+1||reviewed.phase!=='PLAN_REVIEWED'||hash(reviewed)!==previous.promotedRevisionHash||reviewed.plan?.proposalHash!==previous.decision.proposalHash)return unavailable();
  const grant=issueUnifiedGrant(reviewed.context,previous.grant.scope,now()),bootstrap=secret();
  const s:UnifiedLaunchRecord={...previous,grant,version:0,phase:'WAITING_LINK',bootstrapDigest:digest(bootstrap),bootstrapExpiresAt:Math.min(grant.expiresAt,grant.issuedAt+600000),sessionDigest:null,recoveryFrom:previous.grant.id};
  await store.insertRecovery(s);
  return {status:status(s),bootstrap};
 }
 async function link(id:string,bootstrap:unknown){
  const s=await live(id);
  if(s.phase!=='WAITING_LINK'||now()>=s.bootstrapExpiresAt||!matches(bootstrap,s.bootstrapDigest))return unavailable();
  const session=secret();
  const next=await change(s,{phase:s.recoveryFrom?'PLAN_VALIDATED':'LINKED',bootstrapDigest:null,sessionDigest:digest(session)});
  return {status:status(next),session};
 }
 async function authorize(id:string,session:unknown){
  const s=await live(id);
  if(!matches(session,s.sessionDigest))return unavailable();
  return s;
 }
 async function preparedContext(s:UnifiedLaunchRecord){
  const prepared=await store.readPlanning(s.grant.projectId,s.contextRevisionHash);
  if(!prepared||hash(prepared)!==s.contextRevisionHash||prepared.phase!=='CONTEXT_READY'||prepared.context.contextHash!==s.grant.contextHash||prepared.context.projectId!==s.grant.projectId)return unavailable();
  return prepared;
 }
 async function planningContext(id:string,session:unknown){
  const s=await authorize(id,session);if(s.phase!=='LINKED'&&!(s.recoveryFrom&&s.phase==='PLAN_VALIDATED'))return unavailable();
  const prepared=await preparedContext(s),current=await authorize(id,session);
  if(current.version!==s.version)return unavailable();
  return {context:prepared.context,scope:s.grant.scope};
 }
 async function registerPlan(id:string,session:unknown,proposal:unknown){
  const s=await authorize(id,session);
  if(s.phase!=='LINKED')return unavailable();
  const prepared=await preparedContext(s);
  const {plan,decision}=evaluateUnifiedProposal(s.grant,prepared.context,proposal,now());
  // Stage an immutable snapshot, not the current planner pointer. A validated
  // proposal cannot masquerade as a reviewed plan in the historical runner.
  const snapshot:PlannerState={...prepared,phase:'AWAITING_REVIEW',plan};
  const next=await change(s,{phase:'PLAN_VALIDATED',decision,planRevisionHash:hash(snapshot)},snapshot);
  return {status:status(next),plan};
 }
 // A validated plan is not proof that the runner was started. This operation
 // will be called only by the backend coordinator after checking durable
 // reviewed revision, live configuration, runner fencing and session binding.
 async function markRunning(id:string,proposalHash:string){
  const s=await live(id);
  if(s.phase!=='PLAN_VALIDATED'||s.decision?.proposalHash!==proposalHash||!s.planRevisionHash)return unavailable();
  const staged=await store.readPlanning(s.grant.projectId,s.planRevisionHash);
  if(!staged||hash(staged)!==s.planRevisionHash||staged.phase!=='AWAITING_REVIEW'||staged.plan?.proposalHash!==proposalHash||staged.context.contextHash!==s.grant.contextHash)return unavailable();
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
 return {issue,issueRecovery,link,planningContext,registerPlan,markRunning,pause,resume,stop,expire,get,panelStatus};
}
