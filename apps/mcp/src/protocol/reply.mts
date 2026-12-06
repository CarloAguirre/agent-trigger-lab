export type RpcReply={result:unknown}|{error:{code:number;message:string}};
export const result=(value:unknown):RpcReply=>({result:value});
export const error=(code:number,message:string):RpcReply=>({error:{code,message}});
export const toolText=(text:string,structuredContent:unknown):RpcReply=>result({content:[{type:'text',text}],structuredContent});
export const toolUnavailable=(text:string):RpcReply=>result({isError:true,content:[{type:'text',text}]});
