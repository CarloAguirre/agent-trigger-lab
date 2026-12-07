import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline';
const endpoint='http://127.0.0.1:8787/mcp';
const uri='ui://widget/acc-host-probe-v91-r2.html';
const tools=new Set(['open_acc_host_probe_v91','poll_acc_host_probe_v91','echo_acc_host_probe_v91','status_acc_host_probe_v91']);
const methods=new Set(['initialize','ping','tools/list','resources/list','resources/templates/list','resources/read','tools/call']);
const MAX=150000;
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
const error=(id,code,message)=>({jsonrpc:'2.0',id:id??null,error:{code,message}});
/** Diagnostic-only adapter. No admin URL, shell, environment token, execution
 * tool, GitHub tool or caller-selected destination is forwarded. */
export function createClaudeProbeBridge(request=fetch){
 return async(msg)=>{
  if(!record(msg)||msg.jsonrpc!=='2.0'||typeof msg.method!=='string'||Buffer.byteLength(JSON.stringify(msg))>4096)return error(null,-32600,'Invalid request');
  if(msg.id===undefined)return null;
  const id=msg.id;
  if(!(typeof id==='string'||typeof id==='number'&&Number.isSafeInteger(id)))return error(null,-32600,'Invalid request ID');
  const p=msg.params??{};
  if(!record(p)||!methods.has(msg.method)||msg.method==='tools/call'&&!tools.has(p.name)||msg.method==='resources/read'&&p.uri!==uri)return error(id,-32602,'Diagnostic-only bridge');
  try{
   const r=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:JSON.stringify(msg),redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('Unavailable');
   const reader=r.body?.getReader();if(!reader)throw Error('Unavailable');
   let bytes=0;const parts=[];
   try{while(true){const v=await reader.read();if(v.done)break;bytes+=v.value.length;if(bytes>MAX){await reader.cancel();throw Error('Response too large')}parts.push(v.value)}}finally{reader.releaseLock()}
   const reply=JSON.parse(Buffer.concat(parts,bytes).toString('utf8'));
   if(!record(reply)||reply.jsonrpc!=='2.0'||reply.id!==id)throw Error('Invalid reply');
   if(reply.error)return error(id,-32603,'ACC diagnostic unavailable');
   if(!record(reply.result))throw Error('Invalid result');
   if(msg.method==='tools/list'){
    if(!Array.isArray(reply.result.tools))throw Error('Invalid catalog');
    reply.result.tools=reply.result.tools.filter(t=>record(t)&&tools.has(t.name));
   }
   if(msg.method==='resources/list'){
    if(!Array.isArray(reply.result.resources))throw Error('Invalid resources');
    reply.result.resources=reply.result.resources.filter(r=>record(r)&&r.uri===uri);
   }
   if(msg.method==='resources/templates/list')reply.result={resourceTemplates:[]};
   if(msg.method==='resources/read'&&(!Array.isArray(reply.result.contents)||reply.result.contents.some(r=>!record(r)||r.uri!==uri)))throw Error('Invalid resource');
   if(msg.method==='initialize'){reply.result.serverInfo={name:'acc-claude-probe',version:'9.1.0'};reply.result.capabilities={tools:{},resources:{}}}
   return reply;
  }catch{return error(id,-32603,'ACC diagnostic unavailable; check local v9 runtime')}
 };
}
export async function runStdio(input=process.stdin,output=process.stdout,bridge=createClaudeProbeBridge()){
 const lines=createInterface({input,crlfDelay:Infinity});
 for await(const line of lines){
  let msg;
  try{if(Buffer.byteLength(line)>4096)throw Error('Too large');msg=JSON.parse(line)}
  catch{output.write(JSON.stringify(error(null,-32700,'Invalid JSON'))+'\n');continue}
  const result=await bridge(msg);if(result!==null)output.write(JSON.stringify(result)+'\n');
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runStdio();
