import type {IncomingMessage,ServerResponse} from 'node:http';

type RequestWithBody=IncomingMessage & {body?:unknown};
type Handler=(req:IncomingMessage,res:ServerResponse)=>void;
type RawObject=Record<string,unknown>;
const object=(value:unknown):value is RawObject=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value:unknown,keys:readonly string[]):value is RawObject=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const activityKeys=['id','mode','objective','dependencies','acceptance','validation','blockers','principles'];
const scopedActivityKeys=[...activityKeys,'paths'];
const route=/^\/api\/projects\/[a-f0-9-]{36}\/(?:planner(?:\/(context|proposal|approve))?|planning-channel\/(dispatch|sync|cancel))$/;
function valid(action:string,value:unknown):boolean{
 if(action==='approve')return exact(value,['proposalHash']);
 if(action==='proposal'){
  return exact(value,['contextHash','activities'])&&Array.isArray(value.activities)&&value.activities.length<=100&&value.activities.every(a=>exact(a,activityKeys)||exact(a,scopedActivityKeys));
 }
 return exact(value,[]);
}
function reject(res:ServerResponse,error:string){
 res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});
 res.end(JSON.stringify({error}));
}
export function createPlanningRoutes(handler:Handler){
 return (req:RequestWithBody,res:ServerResponse):boolean=>{
  const match=route.exec(req.url??'');
  if(!match)return false;
  const action=match[1]??match[2];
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
    // Exact raw top-level and nested keys before class-transformer strips unknown keys.
    // Schema-specific mode/path and graph semantics stay in validatePlan.
    if(!valid(action,data))throw Error('Solicitud inválida');
    req.body=data;
    if(!res.destroyed)handler(req,res);
   }catch(error:unknown){
    if(!res.destroyed&&!res.headersSent)reject(res,(error instanceof Error?error.message:'Solicitud inválida').slice(0,300));
   }
  })();
  return true;
 };
}
