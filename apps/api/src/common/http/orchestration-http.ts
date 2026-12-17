import type {IncomingMessage,ServerResponse} from 'node:http';
type RequestWithBody=IncomingMessage & {body?:unknown};
type Handler=(req:IncomingMessage,res:ServerResponse)=>void;
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const route=/^\/api\/projects\/[a-f0-9-]{36}\/runner(?:\/(start|stop|resume|review-dependencies|resolve-human|repair))?$/;
function valid(action:string,value:unknown){
 if(action==='resolve-human')return exact(value,['proposalHash','activityId','evidence']);
 if(action==='review-dependencies')return exact(value,['proposalHash','selections'])&&Array.isArray(value.selections)&&value.selections.length<=72&&value.selections.every(s=>exact(s,['activityId','index','text']));
 return exact(value,[]);
}
function reject(res:ServerResponse,error:string){
 res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});
 res.end(JSON.stringify({error}));
}
export function createOrchestrationRoutes(handler:Handler){
 return (req:RequestWithBody,res:ServerResponse):boolean=>{
  if(req.method==='GET'&&/^\/api\/projects\/[a-f0-9-]{36}\/runner\/visual\/[a-f0-9-]{36}\/[a-z][a-z0-9-]{0,39}\/(?:1440|768|390)\/(?:reference|actual|diff)$/.test(req.url??'')){handler(req,res);return true;}
  const match=route.exec(req.url??'');
  if(!match)return false;
  const action=match[1];
  if(req.method==='GET'&&!action){handler(req,res);return true;}
  if(req.method!=='POST'||!action)return false;
  if(req.headers['content-type']!=='application/json'){reject(res,'Expected JSON');return true;}
  void(async()=>{
   try{
    let bytes=0;const parts:Buffer[]=[];
    for await(const chunk of req.iterator({destroyOnReturn:false})){
     const part=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
     bytes+=part.length;
     if(bytes>150000)throw Error('Payload too large');
     parts.push(part);
    }
    const data:unknown=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!valid(action,data))throw Error('Solicitud inválida');
    req.body=data;
    if(!res.destroyed)handler(req,res);
   }catch(error:unknown){
    if(!res.destroyed&&!res.headersSent)reject(res,(error instanceof Error?error.message:'Solicitud inválida').slice(0,250));
   }
  })();
  return true;
 };
}
