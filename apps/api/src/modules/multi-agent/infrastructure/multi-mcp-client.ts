import {PORTS,MULTI_ADMIN_PATH,MULTI_LINK_BYTES,multiSecret,multiUuid,validMultiBinding,validMultiAuthorizedActivity,type MultiAgentBinding,type MultiAuthorizedActivity,type HostProbeStatus} from '@agent/contracts';
type Dict=Record<string,unknown>;
const exact=(v:unknown,keys:string[]):v is Dict=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function check(v:unknown,m='MCP multi-agent unavailable'):asserts v{if(!v)throw Error(m)}
export function createMultiMcpClient(key:string,request:typeof fetch=fetch,port:number=PORTS.emitter){
 check(multiSecret(key)&&Number.isInteger(port)&&port>0&&port<=65535,'Invalid multi-agent bridge configuration');
 async function call(data:unknown){
  const body=JSON.stringify(data);check(Buffer.byteLength(body)<=MULTI_LINK_BYTES);
  const r=await request('http://127.0.0.1:'+port+MULTI_ADMIN_PATH,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body,redirect:'error',signal:AbortSignal.timeout(5000)});
  check(r.ok);
  const reader=r.body?.getReader();check(reader);let bytes=0;const parts:Uint8Array[]=[];
  try{while(true){const p=await reader.read();if(p.done)break;bytes+=p.value.length;if(bytes>4096){await reader.cancel();throw Error('MCP reply too large')}parts.push(p.value)}}finally{reader.releaseLock()}
  return JSON.parse(Buffer.concat(parts,bytes).toString('utf8')) as unknown;
 }
 return {
  async issue(binding:MultiAgentBinding,expiresAt:number){check(validMultiBinding(binding)&&Number.isSafeInteger(expiresAt));const r=await call({action:'issue',binding,expiresAt});check(exact(r,['sessionId','bootstrap'])&&multiUuid(r.sessionId)&&multiSecret(r.bootstrap));return {sessionId:r.sessionId,bootstrap:r.bootstrap}},
  async attach(sessionId:string,context:MultiAuthorizedActivity){check(multiUuid(sessionId)&&validMultiAuthorizedActivity(context));const r=await call({action:'attach',sessionId,context});check(exact(r,['attached'])&&r.attached===true)},
  async complete(sessionId:string,leaseId:string){check(multiUuid(sessionId)&&multiUuid(leaseId));const r=await call({action:'complete',sessionId,leaseId});check(exact(r,['completed'])&&r.completed===true)},
  async status(){const r=await call({action:'status'});check(exact(r,['sessions'])&&Array.isArray(r.sessions)&&r.sessions.length<=2&&r.sessions.every(s=>exact(s,['sessionId','agentId','provider','phase','activityId','panelReady'])&&multiUuid(s.sessionId)&&typeof s.agentId==='string'&&['chatgpt','claude','codex'].includes(String(s.provider))&&['ISSUED','BOUND','REVOKED'].includes(String(s.phase))&&typeof s.panelReady==='boolean'&&(s.activityId===null||typeof s.activityId==='string')));return r.sessions as {sessionId:string;agentId:string;provider:MultiAgentBinding['provider'];phase:'ISSUED'|'BOUND'|'REVOKED';panelReady:boolean;activityId:string|null}[]},
  async probeIssue(provider:'chatgpt'|'claude'){
   check(provider==='chatgpt'||provider==='claude');const r=await call({action:'probe-issue',provider});
   check(exact(r,['probeId','bootstrap','provider','expiresAt'])&&multiUuid(r.probeId)&&multiSecret(r.bootstrap)&&r.provider===provider&&Number.isSafeInteger(r.expiresAt));
   return {probeId:r.probeId,bootstrap:r.bootstrap,provider,expiresAt:Number(r.expiresAt)};
  },
  async probeStatus(){const r=await call({action:'probe-status'});check(exact(r,['probe']));const p=r.probe;if(p===null)return null;
   check(exact(p,['probeId','provider','phase','expiresAt','boundAt','challengeAt','echoAt'])&&multiUuid(p.probeId)&&['chatgpt','claude'].includes(String(p.provider))&&['ISSUED','BOUND','CHALLENGED','ECHOED','EXPIRED'].includes(String(p.phase))&&Number.isSafeInteger(p.expiresAt)&&['boundAt','challengeAt','echoAt'].every(k=>p[k]===null||Number.isSafeInteger(p[k])));return p as unknown as HostProbeStatus;
  },
  async probeCancel(){const r=await call({action:'probe-cancel'});check(exact(r,['cancelled'])&&r.cancelled===true)},
  async reset(executionId:string){check(multiUuid(executionId));const r=await call({action:'reset',executionId});check(exact(r,['reset'])&&r.reset===true)},
  async stop(){const r=await call({action:'stop'});check(exact(r,['stopped'])&&r.stopped===true)}
 };
}
