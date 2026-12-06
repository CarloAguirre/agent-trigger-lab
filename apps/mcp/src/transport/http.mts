import type {IncomingMessage,ServerResponse,Server} from 'node:http';
export function json(res:ServerResponse,status:number,body:unknown){
 res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
 res.end(JSON.stringify(body));
}
export async function readJson(req:IncomingMessage,limit=4096):Promise<unknown>{
 let body='';
 for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>limit)throw Error('body too large')}
 return JSON.parse(body||'{}');
}
export function localPort(server:Server):number{
 const address=server.address();
 if(!address||typeof address==='string')throw Error('TCP listener unavailable');
 return address.port;
}
