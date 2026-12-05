import type {IncomingMessage,ServerResponse} from 'node:http';
import {isGithubConfigRequest,isChatConfigRequest,isPstackConfigRequest} from '@agent/contracts';

type RequestWithBody=IncomingMessage & {body?:unknown};
type Handler=(req:IncomingMessage,res:ServerResponse)=>void;
type Validator=(value:unknown)=>boolean;
const optionsShape=(value:unknown):boolean=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===1&&Object.hasOwn(value,'repository')&&typeof (value as Record<string,unknown>).repository==='string';
const validators:Readonly<Record<string,Validator>>=Object.freeze({github:isGithubConfigRequest,chat:isChatConfigRequest,pstack:isPstackConfigRequest,options:optionsShape});
const route=/^\/api\/projects\/[a-f0-9-]{36}\/integrations(?:\/(github|chat|pstack|health|repositories|options))?$/;

function reject(res:ServerResponse,message:string){
 res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});
 res.end(JSON.stringify({error:message}));
}

export function createIntegrationRoutes(handler:Handler){
 return (req:RequestWithBody,res:ServerResponse):boolean=>{
  const match=route.exec(req.url??'');
  if(!match)return false;
  const kind=match[1];
  if(req.method==='GET'&&(!kind||kind==='health'||kind==='repositories')){
   handler(req,res);
   return true;
  }
  if(req.method!=='POST'||!kind||!Object.hasOwn(validators,kind))return false;
  if(req.headers['content-type']!=='application/json'){
   reject(res,'Expected JSON');
   return true;
  }
  void (async()=>{
   try{
    let bytes=0;const parts:Buffer[]=[];
    for await(const chunk of req.iterator({destroyOnReturn:false})){
     const part=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
     bytes+=part.length;
     if(bytes>150000)throw Error('Payload too large');
     parts.push(part);
    }
    const data:unknown=JSON.parse(Buffer.concat(parts).toString('utf8'));
    // Validate the raw payload before class-transformer strips unknown prototype keys.
    if(!validators[kind](data))throw Error(kind==='options'?'Selección inválida':'Configuración inválida');
    req.body=data;
    if(!res.destroyed)handler(req,res);
   }catch(error:unknown){
    if(!res.destroyed&&!res.headersSent)reject(res,(error instanceof Error?error.message:'Solicitud inválida').slice(0,200));
   }
  })();
  return true;
 };
}
