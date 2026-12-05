import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {PILOT_EDT,pilotBase} from '../../../packages/contracts/src/pilot-targets.mjs';
import {stages} from './taskflow-scope.mjs';
import {contextWarningThreshold,observePayload,contextObservation} from '../../../packages/contracts/src/context-observation.mjs';
import {validWorkspaceDetails} from '../../../packages/contracts/src/workspace-details.mjs';
import {validWorkspaceView} from '../../../packages/contracts/src/workspace-view.mjs';
import {isRepository,isSha,validPaths} from '../../../packages/contracts/src/project-policy.mjs';
const hash=s=>createHash('sha256').update(s).digest();
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const id=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
export function createActivityBridge({now=Date.now,warningThreshold=contextWarningThreshold(process.env.AGENT_CONTEXT_WARNING_TOKENS)}={}){
 const threshold=contextWarningThreshold(warningThreshold);
 let job=null,session=null;
 const viewMatches=(v,c)=>v&&c&&v.projectId===c.projectId&&v.proposalHash===c.proposalHash&&v.repository===c.repository;
 const display=()=>session?.protocol===2&&session.view?{workspace:structuredClone(session.view),contextObservation:contextObservation(session,threshold)}:{};
 const stopSession=(phase,reason=phase)=>{if(session){session.phase=phase;session.reason=reason;if(session.protocol===2&&session.key&&session.view)session.finalKey=session.key;delete session.key;if(job?.context.projectId===session.projectId)job=null}};
 function checkSession(){if(session?.phase==='ACTIVE'&&(now()>=session.deadline||now()-session.lastSeen>180000))stopSession('EXPIRED',now()>=session.deadline?'SESSION_DEADLINE':'HEARTBEAT_TIMEOUT')}
 function sessionStatus(projectId){checkSession();const busy=!!job&&job.context.projectId!==projectId||session?.phase==='ACTIVE'&&session.projectId!==projectId;const authorizationPending=job?.context.projectId===projectId&&job.context.schema===2&&!job.dispatched&&session?.phase!=='ACTIVE';return session?.projectId===projectId?{phase:session.phase,reason:session.reason,lastSeen:session.lastSeen,deadline:session.deadline,delivered:session.sent.length,busy,...(session.protocol===2?{contextObservation:contextObservation(session,threshold),authorizationPending}: {})}: {phase:'NONE',busy,...(job?.context.schema===2&&job.context.projectId===projectId?{authorizationPending}:{})}}
 function expire(){if(job&&now()>=job.expiresAt)job=null}
 function admin(d){expire();checkSession();
 if(exact(d,['action','details'])&&d.action==='workspace-details'){
  if(!validWorkspaceDetails(d.details))throw Error('Invalid workspace details');
  if(job?.context.schema!==2||!viewMatches(d.details,job.context)||!job.view||job.dispatched||session?.phase==='ACTIVE')return {published:false};
  if(d.details.activities.length!==job.view.activities.length||d.details.activities.some((a,i)=>a.id!==job.view.activities[i].id||a.plan.mode!==job.view.activities[i].mode))throw Error('Details do not match workspace');
  job.details=structuredClone(d.details);return {published:true};
 }
 if(exact(d,['action','view'])&&d.action==='workspace-view'){
  const v=d.view;if(!validWorkspaceView(v))throw Error('Invalid workspace view');
  let matched=false;if(job?.context.schema===2&&viewMatches(v,job.context)){job.view=structuredClone(v);matched=true}
  if(session?.phase==='ACTIVE'&&session.protocol===2&&viewMatches(v,session)){session.view=structuredClone(v);matched=true}
  return {published:matched};
 }
 if(exact(d,['action','projectId'])&&id(d.projectId)&&d.action==='session-status')return sessionStatus(d.projectId);
 if(exact(d,['action','projectId'])&&id(d.projectId)&&d.action==='session-stop'){if(session?.projectId===d.projectId)stopSession('STOPPED');return sessionStatus(d.projectId)}
 if(exact(d,['action','projectId'])&&id(d.projectId)&&d.action==='session-reset'){if(session?.projectId===d.projectId&&session.phase!=='ACTIVE')session=null;return sessionStatus(d.projectId)}
 if(exact(d,['action','context'])&&d.action==='start'){
 const c=d.context;
 const general=c?.schema===2;
 const validGeneral=general&&isRepository(c.repository)&&isSha(c.base)&&/^[a-f0-9]{64}$/.test(c.edtSha||'')&&/^[a-f0-9]{64}$/.test(c.proposalHash||'')&&c.branch==='experiment/project-'+c.projectId&&typeof c.activityId==='string'&&c.activityId.length>0&&c.activityId.length<=200&&c.activity?.id===c.activityId&&c.activity.mode==='AGENT'&&validPaths(c.paths)&&JSON.stringify(c.paths)===JSON.stringify(c.activity.paths)&&Number.isSafeInteger(c.maxActivities)&&c.maxActivities>0&&c.maxActivities<=100;
 if(job||session?.phase==='ACTIVE'&&(session.projectId!==c?.projectId||session.repository!==c?.repository||session.protocol!==(general?2:1)||(general&&session.proposalHash!==c?.proposalHash))||!id(c?.projectId)||(general?!validGeneral:(c.edtSha!==PILOT_EDT||!pilotBase(c.repository)||!isSha(c.base)||c.branch!=='experiment/taskflow-'+c.projectId||!Object.hasOwn(stages,c.wbs)||(c.wbs==='T01.001'?(c.base!==pilotBase(c.repository)||c.path!=='packages/contracts/src/index.ts'):(JSON.stringify(c.paths)!==JSON.stringify([...stages[c.wbs].required,...stages[c.wbs].optional])))))||!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=now()||c.expiresAt>now()+600000||Buffer.byteLength(JSON.stringify(c))>20000)throw Error('Invalid activity scope');
 const ticket=randomBytes(32).toString('hex');job={context:structuredClone(c),key:hash(ticket),ticket,expiresAt:c.expiresAt,dispatched:false};return {ticket};
 }
 if(exact(d,['action','projectId'])&&d.action==='cancel'&&id(d.projectId)){if(job?.context.projectId===d.projectId)job=null;return {cancelled:true}}
 throw Error('Invalid activity request');
 }
 function claim(ticket,protocol=1){expire();checkSession();if(!job||(job.context.schema===2?2:1)!==protocol||(protocol===2&&(!job.dispatched||session?.phase!=='ACTIVE'))||!hex(ticket)||!timingSafeEqual(hash(ticket),job.key))throw Error('Unavailable');const c=job.context;job=null;if(protocol===2&&session?.projectId===c.projectId){const measure=observePayload(c);session.bytes+=measure.bytes;session.estimatedTokens+=measure.estimatedTokens;session.claimed++}return c}
 function sessionCall(d,protocol=1){
 expire();checkSession();
 if(exact(d,['action','code'])&&d.action==='arm'){
  if(!job||(job.context.schema===2?2:1)!==protocol||job.dispatched||!hex(d.code)||!timingSafeEqual(hash(d.code),job.key)||session?.phase==='ACTIVE')throw Error('Unavailable');
  const token=randomBytes(32).toString('hex');
  session={projectId:job.context.projectId,repository:job.context.repository,protocol,proposalHash:job.context.proposalHash,maxActivities:protocol===2?job.context.maxActivities:5,key:hash(token),phase:'ACTIVE',deadline:now()+3000000,lastSeen:now(),startedAt:now(),sent:[],bytes:0,estimatedTokens:0,claimed:0,...(protocol===2&&job.view?{view:structuredClone(job.view)}:{})};
  return {phase:'ACTIVE',token,repository:session.repository,maxActivities:session.maxActivities,deadline:session.deadline,...display(),...(protocol===2&&job.details?{workspaceDetails:structuredClone(job.details)}:{})};
 }
 if(protocol===2&&exact(d,['action','code'])&&d.action==='poll'&&hex(d.code)&&session?.protocol===2&&session.phase!=='ACTIVE'&&session.finalKey&&now()<session.deadline&&timingSafeEqual(hash(d.code),session.finalKey)){delete session.finalKey;return {phase:'STOPPED',...display()}}
 if(!exact(d,['action','code'])||!hex(d.code)||session?.phase!=='ACTIVE'||session.protocol!==protocol||!session.key||!timingSafeEqual(hash(d.code),session.key))return {phase:'STOPPED'};
 if(d.action==='stop'){stopSession('STOPPED');return {phase:'STOPPED'}}
 if(d.action!=='poll')throw Error('Invalid action');
 session.lastSeen=now();
 if(!job||job.context.projectId!==session.projectId||job.dispatched)return {phase:'WAITING',...display()};
 const activityKey=protocol===2?job.context.activityId:job.context.wbs;
 if(session.sent.length>=session.maxActivities||session.sent.includes(activityKey)){stopSession('STOPPED');return {phase:'STOPPED'}}
 job.dispatched=true;session.sent.push(activityKey);
 return {phase:'READY',repository:session.repository,wbs:job.context.wbs,activityId:activityKey,ticket:job.ticket,expiresAt:job.expiresAt,deadline:session.deadline,...display()};
 }
 return {admin,claim,sessionCall};
}
