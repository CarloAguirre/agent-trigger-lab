import {timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {LocalSecurityPolicy} from '../../security/local-security.policy.js';
import type {createLocalCd} from './local-cd.service.js';
type Service=ReturnType<typeof createLocalCd>;
const route=/^\/api\/local-cd\/(pair|poll|progress|report|disconnect)$/;
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function send(res:ServerResponse,status:number,body:unknown){if(!res.destroyed&&!res.headersSent){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body))}}
async function body(req:IncomingMessage):Promise<unknown>{
 const parts:Buffer[]=[];let bytes=0;for await(const chunk of req.iterator({destroyOnReturn:false})){const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);bytes+=b.length;if(bytes>8192)throw Error('Too large');parts.push(b)}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
// Non-browser, loopback-only endpoint. Pairing requires dashboard capability;
// all later calls accept only the scoped connector key.
export function createLocalCdHandler(security:LocalSecurityPolicy,service:Service,assertOwned:()=>void){
 return (req:IncomingMessage,res:ServerResponse):boolean=>{
  if(req.url==='/api/local-cd/status'){
   security.headers(res);
   const denial=security.check(req,true);
   if(req.socket.remoteAddress!=='127.0.0.1'||req.method!=='GET'){send(res,403,{error:'Local status required'});return true;}
   if(denial){send(res,denial.status,{error:denial.error});return true;}
   try{assertOwned();send(res,200,service.status());}catch{send(res,409,{error:'Local connector unavailable'});}return true;
  }
  const match=route.exec(req.url??'');if(!match)return false;
  security.headers(res);
  if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==new URL(security.origin).host||req.headers.origin!==undefined||req.method!=='POST'||req.headers['content-type']!=='application/json'){send(res,403,{error:'Local connector required'});return true}
  const authorization=req.headers.authorization,token=typeof authorization==='string'?/^Bearer ([a-f0-9]{64})$/.exec(authorization)?.[1]:undefined;
  if(!token||match[1]==='pair'&&!timingSafeEqual(Buffer.from(token),Buffer.from(security.token))){send(res,401,{error:'Connector authorization required'});return true}
  void(async()=>{try{
   const data=await body(req);if(res.destroyed)return;assertOwned();
   let result:unknown;
   if(match[1]==='pair'){if(exact(data,['repository']))result=service.pair(data.repository);else if(exact(data,['repository','workspace','mode'])&&data.mode==='CLAUDE'&&typeof data.workspace==='string')result=service.pair(data.repository,data.workspace);else throw Error('Invalid request')}
   else if(match[1]==='progress'){if(!exact(data,['after']))throw Error('Invalid request');result=await service.progress(token,data.after)}
   else if(match[1]==='report')result=service.report(token,data);
   else{if(!exact(data,[]))throw Error('Invalid request');result=match[1]==='poll'?service.poll(token):service.disconnect(token)}
   send(res,200,result);
  }catch{send(res,409,{error:'Local connector unavailable'});}})();
  return true;
 };
}
