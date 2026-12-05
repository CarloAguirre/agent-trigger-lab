import type {IncomingMessage,ServerResponse} from 'node:http';
import {isProjectImportRequest} from '@agent/contracts';

type RequestWithBody=IncomingMessage & {body?:unknown};
type Handler=(req:IncomingMessage,res:ServerResponse)=>void;

function reject(res:ServerResponse,error:string){
 res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});
 res.end(JSON.stringify({error}));
}

export function createProjectRoutes(handler:Handler){
 let importing=false;
 return (req:RequestWithBody,res:ServerResponse):boolean=>{
  if(req.method==='GET'&&(req.url==='/api/projects'||/^\/api\/projects\/[a-f0-9-]{36}$/.test(req.url??''))){
   handler(req,res);
   return true;
  }
  if(req.method!=='POST'||req.url!=='/api/projects/import')return false;
  if(importing){
   res.writeHead(409,{'Content-Type':'application/json; charset=utf-8'});
   res.end(JSON.stringify({error:'Ya hay una importación en curso'}));
   return true;
  }
  if(req.headers['content-type']!=='application/json'){
   reject(res,'Se requiere JSON');
   return true;
  }
  importing=true;
  const release=()=>{importing=false;};
  res.once('finish',release);
  res.once('close',release);
  void (async()=>{
   try{
    let bytes=0;const parts:Buffer[]=[];
    // Do not destroy the socket on early loop exit: preserve the existing 400 response.
    for await(const chunk of req.iterator({destroyOnReturn:false})){
     const part=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
     bytes+=part.length;
     if(bytes>12*1024*1024)throw Error('Archivo excede límite');
     parts.push(part);
    }
    const value:unknown=JSON.parse(Buffer.concat(parts).toString('utf8'));
    // Exact raw shape before class-transformer can discard prototype-related keys.
    if(!isProjectImportRequest(value))throw Error('Solicitud de importación inválida');
    req.body=value;
    if(!res.destroyed)handler(req,res);
   }catch(error:unknown){
    if(!res.destroyed&&!res.headersSent)reject(res,'Importación rechazada: '+(error instanceof Error?error.message:'Solicitud inválida').slice(0,300));
   }
  })();
  return true;
 };
}
