import {timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {UNIFIED_LINK_PATH,UNIFIED_PLANNING_BYTES,unifiedSecret,validUnifiedLinkRequest,validUnifiedLinkReply,validUnifiedStatus,validUnifiedPlanningContext,type UnifiedLinkReply,type UnifiedLaunchStatus,type UnifiedPlanningContext} from '@agent/contracts';
export interface UnifiedLinkPort {
 link(id:string,bootstrap:string):Promise<UnifiedLinkReply>;
 panelStatus(id:string,session:string):Promise<UnifiedLaunchStatus>;
 planningContext(id:string,session:string):Promise<UnifiedPlanningContext>;
 registerPlan(id:string,session:string,proposal:unknown):Promise<{status:UnifiedLaunchStatus}>;
}
const unavailable={error:'Unified workspace unavailable'};
function reply(res:ServerResponse,status:number,body:unknown){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
 res.end(JSON.stringify(body));
}
function authorized(req:IncomingMessage,port:number,key:string){
 const provided=req.headers.authorization,expected='Bearer '+key;
 return req.socket.remoteAddress==='127.0.0.1'&&req.headers.host==='127.0.0.1:'+port&&req.headers.origin===undefined&&
 typeof provided==='string'&&Buffer.byteLength(provided)===Buffer.byteLength(expected)&&timingSafeEqual(Buffer.from(provided),Buffer.from(expected));
}
// Internal, loopback-only, narrowly scoped transport. This cannot issue grants,
// promote staged plans or initiate execution, even with the process credential.
export function createUnifiedLinkHandler(port:number,key:string,service:UnifiedLinkPort,assertOwned:()=>void){
 if(!unifiedSecret(key)||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid unified link configuration');
 return (req:IncomingMessage,res:ServerResponse):boolean=>{
  if(req.url!==UNIFIED_LINK_PATH)return false;
  if(req.method!=='POST'||!authorized(req,port,key)||req.headers['content-type']!=='application/json'){reply(res,403,unavailable);return true}
  void(async()=>{
   try{
    const parts:Buffer[]=[];let bytes=0;
    for await(const chunk of req.iterator({destroyOnReturn:false})){
     const part=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
     bytes+=part.length;if(bytes>UNIFIED_PLANNING_BYTES)throw Error('Request too large');parts.push(part);
    }
    const data:unknown=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!validUnifiedLinkRequest(data)||(data.action!=='submit'&&bytes>4096)||res.destroyed)return reply(res,400,unavailable);
    assertOwned();
    let value:unknown;
    switch(data.action){
     case 'link':value=await service.link(data.launchId,data.bootstrap);if(!validUnifiedLinkReply(value)||value.status.launchId!==data.launchId)throw Error('Invalid unified reply');break;
     case 'context':value=await service.planningContext(data.launchId,data.session);if(!validUnifiedPlanningContext(value))throw Error('Invalid unified context');break;
     case 'submit':value=(await service.registerPlan(data.launchId,data.session,data.proposal)).status;if(!validUnifiedStatus(value)||value.launchId!==data.launchId||value.phase!=='PLAN_VALIDATED')throw Error('Invalid unified reply');break;
     case 'status':value=await service.panelStatus(data.launchId,data.session);if(!validUnifiedStatus(value)||value.launchId!==data.launchId)throw Error('Invalid unified reply');break;
    }
    assertOwned();
    if(Buffer.byteLength(JSON.stringify(value))>UNIFIED_PLANNING_BYTES)throw Error('Reply too large');
    if(!res.destroyed)reply(res,200,value);
   }catch{if(!res.destroyed&&!res.headersSent)reply(res,409,unavailable)}
  })();
  return true;
 };
}
