import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {PILOT_SHA,PILOT_EDT} from './planning-bridge.mjs';
import {stages} from './taskflow-scope.mjs';
const hash=s=>createHash('sha256').update(s).digest();
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const id=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
export function createActivityBridge({now=Date.now}={}){
 let job=null;
 function expire(){if(job&&now()>=job.expiresAt)job=null}
 function admin(d){expire();
 if(exact(d,['action','context'])&&d.action==='start'){
 const c=d.context;
 if(job||!id(c?.projectId)||c.edtSha!==PILOT_EDT||c.repository!=='CarloAguirre/agent_test_app'||!(/^[a-f0-9]{40}$/.test(c.base||''))||c.branch!=='experiment/taskflow-'+c.projectId||!Object.hasOwn(stages,c.wbs)||(c.wbs==='T01.001'?(c.base!==PILOT_SHA||c.path!=='packages/contracts/src/index.ts'):(JSON.stringify(c.paths)!==JSON.stringify([...stages[c.wbs].required,...stages[c.wbs].optional])))||!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=now()||c.expiresAt>now()+600000||Buffer.byteLength(JSON.stringify(c))>20000)throw Error('Invalid activity scope');
 const ticket=randomBytes(32).toString('hex');job={context:structuredClone(c),key:hash(ticket),expiresAt:c.expiresAt};return {ticket};
 }
 if(exact(d,['action','projectId'])&&d.action==='cancel'&&id(d.projectId)){if(job?.context.projectId===d.projectId)job=null;return {cancelled:true}}
 throw Error('Invalid activity request');
 }
 function claim(ticket){expire();if(!job||!hex(ticket)||!timingSafeEqual(hash(ticket),job.key))throw Error('Unavailable');const c=job.context;job=null;return c}
 return {admin,claim};
}
