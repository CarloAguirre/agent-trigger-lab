import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {PILOT_EDT,pilotBase} from '../../../packages/contracts/src/pilot-targets.mjs';
import {stages} from './taskflow-scope.mjs';
const hash=s=>createHash('sha256').update(s).digest();
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const id=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
export function createActivityBridge({now=Date.now}={}){
 let job=null,session=null;
 const stopSession=phase=>{if(session){session.phase=phase;delete session.key;if(job?.context.projectId===session.projectId)job=null}};
 function checkSession(){if(session?.phase==='ACTIVE'&&(now()>=session.deadline||now()-session.lastSeen>180000))stopSession('EXPIRED')}
 function sessionStatus(projectId){checkSession();return {phase:session?.projectId===projectId?session.phase:'NONE'}}
 function expire(){if(job&&now()>=job.expiresAt)job=null}
 function admin(d){expire();checkSession();
 if(exact(d,['action','projectId'])&&id(d.projectId)&&d.action==='session-status')return sessionStatus(d.projectId);
 if(exact(d,['action','projectId'])&&id(d.projectId)&&d.action==='session-stop'){if(session?.projectId===d.projectId)stopSession('STOPPED');return sessionStatus(d.projectId)}
 if(exact(d,['action','projectId'])&&id(d.projectId)&&d.action==='session-reset'){if(session?.projectId===d.projectId&&session.phase!=='ACTIVE')session=null;return sessionStatus(d.projectId)}
 if(exact(d,['action','context'])&&d.action==='start'){
 const c=d.context;
 if(job||session?.phase==='ACTIVE'&&(session.projectId!==c?.projectId||session.repository!==c?.repository)||!id(c?.projectId)||c.edtSha!==PILOT_EDT||!pilotBase(c.repository)||!(/^[a-f0-9]{40}$/.test(c.base||''))||c.branch!=='experiment/taskflow-'+c.projectId||!Object.hasOwn(stages,c.wbs)||(c.wbs==='T01.001'?(c.base!==pilotBase(c.repository)||c.path!=='packages/contracts/src/index.ts'):(JSON.stringify(c.paths)!==JSON.stringify([...stages[c.wbs].required,...stages[c.wbs].optional])))||!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=now()||c.expiresAt>now()+600000||Buffer.byteLength(JSON.stringify(c))>20000)throw Error('Invalid activity scope');
 const ticket=randomBytes(32).toString('hex');job={context:structuredClone(c),key:hash(ticket),ticket,expiresAt:c.expiresAt,dispatched:false};return {ticket};
 }
 if(exact(d,['action','projectId'])&&d.action==='cancel'&&id(d.projectId)){if(job?.context.projectId===d.projectId)job=null;return {cancelled:true}}
 throw Error('Invalid activity request');
 }
 function claim(ticket){expire();checkSession();if(!job||!hex(ticket)||!timingSafeEqual(hash(ticket),job.key))throw Error('Unavailable');const c=job.context;job=null;return c}
 function sessionCall(d){
 expire();checkSession();
 if(exact(d,['action','code'])&&d.action==='arm'){
  if(!job||job.dispatched||!hex(d.code)||!timingSafeEqual(hash(d.code),job.key)||session?.phase==='ACTIVE')throw Error('Unavailable');
  const token=randomBytes(32).toString('hex');
  session={projectId:job.context.projectId,repository:job.context.repository,key:hash(token),phase:'ACTIVE',deadline:now()+3000000,lastSeen:now(),sent:[]};
  return {phase:'ACTIVE',token,repository:session.repository,deadline:session.deadline};
 }
 if(!exact(d,['action','code'])||!hex(d.code)||session?.phase!=='ACTIVE'||!session.key||!timingSafeEqual(hash(d.code),session.key))return {phase:'STOPPED'};
 if(d.action==='stop'){stopSession('STOPPED');return {phase:'STOPPED'}}
 if(d.action!=='poll')throw Error('Invalid action');
 session.lastSeen=now();
 if(!job||job.context.projectId!==session.projectId||job.dispatched)return {phase:'WAITING'};
 if(session.sent.length>=5||session.sent.includes(job.context.wbs)){stopSession('STOPPED');return {phase:'STOPPED'}}
 job.dispatched=true;session.sent.push(job.context.wbs);
 return {phase:'READY',repository:session.repository,wbs:job.context.wbs,ticket:job.ticket,expiresAt:job.expiresAt,deadline:session.deadline};
 }
 return {admin,claim,sessionCall};
}
