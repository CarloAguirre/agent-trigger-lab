import {timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {MULTI_CLAIM_PATH,MULTI_LINK_BYTES,multiSecret,validMultiAuthorizedActivity,type MultiAuthorizedActivity} from '@agent/contracts';
function reply(res:ServerResponse,status:number,body:unknown){
 res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));
}
export function createMultiClaimHandler(port:number,key:string,claim:(c:MultiAuthorizedActivity)=>Promise<boolean>,assertOwned:()=>void){
 if(!multiSecret(key)||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid multi-agent claim configuration');
 const expected=Buffer.from('Bearer '+key);
 return (req:IncomingMessage,res:ServerResponse):boolean=>{
  if(req.url!==MULTI_CLAIM_PATH)return false;
  const provided=req.headers.authorization;
  if(req.method!=='POST'||req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:'+port||req.headers.origin!==undefined||req.headers['content-type']!=='application/json'||typeof provided!=='string'||Buffer.byteLength(provided)!==expected.length||!timingSafeEqual(Buffer.from(provided),expected)){reply(res,403,{error:'Unavailable'});return true}
  void(async()=>{
   try{
    let bytes=0;const parts:Buffer[]=[];
    for await(const chunk of req.iterator({destroyOnReturn:false})){const p=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);bytes+=p.length;if(bytes>MULTI_LINK_BYTES)throw Error('Request too large');parts.push(p)}
    const data:unknown=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!validMultiAuthorizedActivity(data)||res.destroyed)throw Error('Invalid activity');
    assertOwned();const accepted=await claim(data);assertOwned();
    if(!res.destroyed)reply(res,accepted===true?200:409,accepted===true?{claimed:true}:{error:'Unavailable'});
   }catch{if(!res.destroyed&&!res.headersSent)reply(res,409,{error:'Unavailable'})}
  })();return true;
 };
}
