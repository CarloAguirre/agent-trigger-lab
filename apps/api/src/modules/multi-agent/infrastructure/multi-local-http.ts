import type {IncomingMessage,ServerResponse} from 'node:http';
import {multiSecret} from '@agent/contracts';
import type {LocalSecurityPolicy} from '../../../security/local-security.policy.js';
import type {createMultiRuntime} from '../services/multi-runtime.js';
const route=/^\/api\/projects\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/multi-agent(?:\/(play|stop|accept-human|probe-issue|probe-status|probe-cancel))?$/;
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function reply(res:ServerResponse,status:number,body:unknown){if(!res.destroyed&&!res.headersSent){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body))}}
async function read(req:IncomingMessage){
 let bytes=0;const parts:Buffer[]=[];
 for await(const chunk of req.iterator({destroyOnReturn:false})){const p=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);bytes+=p.length;if(bytes>8192)throw Error('Too large');parts.push(p)}
 return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;
}
export function createMultiLocalHandler(security:LocalSecurityPolicy,runtime:ReturnType<typeof createMultiRuntime>,assertOwned:()=>void){
 return (req:IncomingMessage,res:ServerResponse):boolean=>{
  const m=route.exec(req.url??'');if(!m)return false;
  security.headers(res);const denial=security.check(req,true);
  if(req.socket.remoteAddress!=='127.0.0.1'){reply(res,403,{error:'Loopback required'});return true}
  if(denial){reply(res,denial.status,{error:denial.error});return true}
  const [,id,action]=m;
  if((action?req.method!=='POST':req.method!=='GET')||(action&&req.headers['content-type']!=='application/json')){reply(res,405,{error:'Invalid method'});return true}
  void(async()=>{
   try{
    assertOwned();if(!action){reply(res,200,await runtime.status(id));return}
    const data=await read(req);if(res.destroyed)return;assertOwned();
    if(action==='play'&&exact(data,['proposalHash','agentCount','experimentalHostConfirmed'])&&multiSecret(data.proposalHash)&&(data.agentCount===1||data.agentCount===2)&&data.experimentalHostConfirmed===true){
     reply(res,200,await runtime.play(id,{proposalHash:data.proposalHash,agentCount:data.agentCount,experimentalHostConfirmed:true}));return;
    }
    if(action==='probe-issue'&&exact(data,['provider'])&&(data.provider==='chatgpt'||data.provider==='claude')){reply(res,200,await runtime.probeIssue(id,data.provider));return}
    if(action==='probe-status'&&exact(data,[])){reply(res,200,await runtime.probeStatus(id));return}
    if(action==='probe-cancel'&&exact(data,[])){reply(res,200,await runtime.probeCancel(id));return}
    if(action==='stop'&&exact(data,[])){reply(res,200,await runtime.stop(id));return}
    if(action==='accept-human'&&exact(data,['proposalHash','activityId','evidence'])&&multiSecret(data.proposalHash)&&typeof data.activityId==='string'&&data.activityId.length>0&&data.activityId.length<=240&&typeof data.evidence==='string'&&data.evidence.length>0&&data.evidence.length<=2000){reply(res,200,await runtime.acceptHuman(id,data.proposalHash,data.activityId,data.evidence));return}
    reply(res,400,{error:'Invalid request'});
   }catch(e){reply(res,409,{error:e instanceof Error&&e.message==='Reviewed activity cannot be delivered by the panel'?'Una actividad aprobada no cumple el contrato de entrega del panel. Revisa alcance, criterios, principios y tamaño antes de Play.':'Multi-agent operation unavailable. Review local state; do not retry an uncertain action.'})}
  })();return true;
 };
}
