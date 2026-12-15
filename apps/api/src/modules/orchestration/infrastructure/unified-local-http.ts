import {validLaunchSelection} from '@agent/contracts';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {LocalSecurityPolicy} from '../../../security/local-security.policy.js';
import {sendLocalJson} from '../../../security/local-http.filter.js';
import type {UnifiedLocalPort} from '../services/unified-local.service.js';
const route=/^\/api\/projects\/([a-f0-9-]{36})\/unified-launch(?:\/([a-f0-9-]{36})\/stop)?$/;
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
async function read(req:IncomingMessage):Promise<unknown>{
 let bytes=0;const parts:Buffer[]=[];
 for await(const chunk of req.iterator({destroyOnReturn:false})){const part=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);bytes+=part.length;if(bytes>65536)throw Error('Request too large');parts.push(part)}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
export function createUnifiedLocalHandler(security:LocalSecurityPolicy,service:UnifiedLocalPort){
 return (req:IncomingMessage,res:ServerResponse):boolean=>{
  const match=route.exec(req.url??'');if(!match)return false;
  security.headers(res);const denial=security.check(req,true);
  if(denial){sendLocalJson(res,denial.status,denial.error);return true}
  const [,projectId,launchId]=match;
  if(!(req.method==='POST'||req.method==='GET'&&!launchId)){sendLocalJson(res,405,'Invalid method');return true}
  if(req.method==='POST'&&req.headers['content-type']!=='application/json'){sendLocalJson(res,400,'Expected JSON');return true}
  void(async()=>{
   try{
    let body:unknown;
    if(req.method==='GET')body={status:await service.active(projectId)};
    else{
     const data=await read(req);if(res.destroyed)return;
     if(launchId){if(!exact(data,[])){sendLocalJson(res,400,'Invalid request');return}body={status:await service.stop(projectId,launchId)}}
     else{if(!validLaunchSelection(data)){sendLocalJson(res,400,'Invalid request');return}body=await service.issue(projectId,data)}
    }
    if(!res.destroyed){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body))}
   }catch{sendLocalJson(res,409,'Solicitud no disponible. Revisa el alcance, integraciones y estado actual en ACC.')}
  })();
  return true;
 };
}
