import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {validatePlan} from '../../api/src/planner.mjs';
import {validGeneralContext} from '../../../packages/contracts/src/project-policy.mjs';
import {PILOT_EDT,pilotBase} from '../../../packages/contracts/src/pilot-targets.mjs';
export {PILOT_EDT,PILOT_SHA,eligiblePilot} from '../../../packages/contracts/src/pilot-targets.mjs';
const digest=s=>createHash('sha256').update(s).digest();
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const fail=()=>{throw Error('Solicitud piloto inválida, vencida o no disponible')};
export function createPlanningBridge({now=Date.now,ttl=600000}={}){
 let job=null;
 function expire(){if(job&&['WAITING_CHAT','CLAIMED','RECEIVED'].includes(job.phase)&&now()>=job.expiresAt){job.phase='EXPIRED';delete job.context;delete job.proposal;delete job.key}}
 function view(id){expire();if(!job||job.projectId!==id)return null;return {projectId:id,phase:job.phase,expiresAt:job.expiresAt,contextHash:job.contextHash}}
 function start(context){
 expire();
 if(!context||!uuid(context.projectId)||!hex(context.contextHash)||!(validGeneralContext(context)||(context.edtSha===PILOT_EDT&&!!pilotBase(context.repository?.name)&&context.repository?.branch==='main'&&context.repository?.sha===pilotBase(context.repository?.name)&&context.activities?.length===6&&context.schema!==2))||Buffer.byteLength(JSON.stringify(context))>100000)fail();
 if(job&&['WAITING_CHAT','CLAIMED','RECEIVED'].includes(job.phase))throw Error('Ya existe una solicitud activa. Cancélala o espera su vencimiento.');
 const ticket=randomBytes(32).toString('hex');
 job={projectId:context.projectId,contextHash:context.contextHash,context:structuredClone(context),key:digest(ticket),phase:'WAITING_CHAT',expiresAt:now()+ttl};
 return {...view(job.projectId),ticket};
 }
 function authorize(ticket){expire();if(!hex(ticket)||!job?.key||!timingSafeEqual(digest(ticket),job.key))fail()}
 function claim(ticket,protocol=1){authorize(ticket);if((job.context?.schema===2?2:1)!==protocol||job.phase!=='WAITING_CHAT')fail();job.phase='CLAIMED';return structuredClone(job.context)}
 function submit(ticket,proposal,protocol=1){
 authorize(ticket);if((job.context?.schema===2?2:1)!==protocol||job.phase!=='CLAIMED')fail();
 try{validatePlan(job.context,proposal)}catch{job.phase='REJECTED';delete job.context;delete job.key;throw Error('Propuesta rechazada por el validador. No se reintentará automáticamente.')}
 job.proposal=structuredClone(proposal);job.phase='RECEIVED';delete job.context;delete job.key;
 return {phase:'RECEIVED',contextHash:job.contextHash};
 }
 function cancel(id){const s=view(id);if(!s||!['WAITING_CHAT','CLAIMED','RECEIVED'].includes(s.phase))return s;job.phase='CANCELLED';delete job.context;delete job.proposal;delete job.key;return view(id)}
 function result(id){const s=view(id);return s?.phase==='RECEIVED'?{...s,proposal:structuredClone(job.proposal)}:s}
 function finish(id,contextHash){const s=view(id);if(s?.phase!=='RECEIVED'||s.contextHash!==contextHash)fail();job.phase='REGISTERED';delete job.proposal;return view(id)}
 function admin(data){if(exact(data,['action','context'])&&data.action==='start')return start(data.context);
 if(!uuid(data?.projectId))fail();
 if(exact(data,['action','projectId'])&&data.action==='status')return result(data.projectId);
 if(exact(data,['action','projectId'])&&data.action==='cancel')return cancel(data.projectId);
 if(exact(data,['action','projectId','contextHash'])&&data.action==='finish')return finish(data.projectId,data.contextHash);
 fail()}
 return {admin,claim,submit};
}
