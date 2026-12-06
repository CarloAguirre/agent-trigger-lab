import {timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {UNIFIED_LINK_PATH,unifiedSecret,validUnifiedLinkRequest,validUnifiedLinkReply,validUnifiedStatus,type UnifiedLinkReply,type UnifiedLaunchStatus} from '@agent/contracts';
export interface UnifiedLinkPort {
 link(id:string,bootstrap:string):Promise<UnifiedLinkReply>;
 panelStatus(id:string,session:string):Promise<UnifiedLaunchStatus>;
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
// approve plans or initiate execution, even with the process credential.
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
     bytes+=part.length;if(bytes>4096)throw Error('Request too large');parts.push(part);
    }
    const data:unknown=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!validUnifiedLinkRequest(data)||res.destroyed)return reply(res,400,unavailable);
    assertOwned();
    const value=data.action==='link'?await service.link(data.launchId,data.bootstrap):await service.panelStatus(data.launchId,data.session);
    assertOwned();
    if(data.action==='link'?!validUnifiedLinkReply(value)||value.status.launchId!==data.launchId:!validUnifiedStatus(value)||value.launchId!==data.launchId)throw Error('Invalid unified reply');
    if(!res.destroyed)reply(res,200,value);
   }catch{if(!res.destroyed&&!res.headersSent)reply(res,409,unavailable)}
  })();
  return true;
 };
}
