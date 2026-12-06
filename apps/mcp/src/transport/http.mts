import type {IncomingMessage,ServerResponse,Server} from 'node:http';
export function json(res:ServerResponse,status:number,body:unknown){
 res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
 res.end(JSON.stringify(body));
}
export async function readJson(req:IncomingMessage,limit=4096):Promise<unknown>{
 const chunks:Buffer[]=[];let bytes=0;
 for await(const chunk of req){
  const part=Buffer.isBuffer(chunk)?chunk:typeof chunk==='string'?Buffer.from(chunk,'utf8'):null;
  if(!part)throw Error('invalid body chunk');
  bytes+=part.length;if(bytes>limit)throw Error('body too large');chunks.push(part);
 }
 return JSON.parse(Buffer.concat(chunks,bytes).toString('utf8')||'{}');
}
export function localPort(server:Server):number{
 const address=server.address();
 if(!address||typeof address==='string')throw Error('TCP listener unavailable');
 return address.port;
}
