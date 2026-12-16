import { multiAgentUri } from '../modules/workspace/multi-agent-tools.mjs';
import { mimeType } from './assets.mjs';
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
:root{color-scheme:light dark}body{font:14px system-ui;margin:0;padding:20px}h2{font-size:20px}.card{border:1px solid #8885;border-radius:12px;padding:16px;margin:12px 0}p{line-height:1.5;overflow-wrap:anywhere}button{padding:8px 14px;border:1px solid #8888;border-radius:8px;background:transparent;color:inherit}button:disabled{opacity:.45}.muted{opacity:.7}
</style></head><body><header><strong>Agent Control Center</strong><p class="muted">Multi-Agent · v9 experimental · r4</p></header><main><h2 id="agent">Agente individual</h2><div class="card"><p id="status" role="status">Esperando vinculación segura…</p><p id="activity" class="muted">Sin actividad autorizada.</p></div><button id="stop" disabled>Detener todos los despachos</button><p class="muted">Mantén este panel abierto. ACC controla ramas, PR y CI/CD. Detener no revierte commits.</p></main><script>
(()=>{
const agent=document.getElementById('agent'),status=document.getElementById('status'),activity=document.getElementById('activity'),stop=document.getElementById('stop');
let view=null,ready=false,preflight=false,closed=false,seq=10,request=null,timer=null,timeout=null,boot=null,hydrateTimer=null,meta=null,output=null,expected=null;
const sent=new Set();let stopCause='';
const post=m=>window.parent.postMessage({jsonrpc:'2.0',...m},'*');
const idOk=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const keyOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function clear(){clearTimeout(timer);clearTimeout(timeout);clearTimeout(boot);clearTimeout(hydrateTimer)}
function halt(message){closed=true;clear();request=null;view=null;meta=null;output=null;expected=null;stop.disabled=true;status.textContent=message}
function send(method,params,kind,ms=12000){
 clearTimeout(timeout);const id=++seq;request={id,kind};
 timeout=setTimeout(()=>{if(kind==='stop')halt(stopCause+' · Revocación no confirmada. Detén ACC Web.');else requestStop(kind==='message'?'CONTINUATION_TIMEOUT: el host no confirmó ui/message.':kind==='claim'?'CLAIM_TIMEOUT: reclamación persistente no confirmada.':kind==='preflight'?'PREFLIGHT_TIMEOUT: canal privado de despacho no confirmado.':'POLL_TIMEOUT: el host no confirmó la consulta de estado.')},ms);
 post({id,method,params});
}
function requestStop(message){
 if(closed||!view||request?.kind==='stop')return;
 clearTimeout(timer);stopCause=message;status.textContent=message+' Revocando despacho…';stop.disabled=true;
 send('tools/call',{name:'stop_multi_agent_v90',arguments:{sessionId:view.sessionId,viewKey:view.viewKey}},'stop');
}
function poll(){
 if(!ready||!view||closed||request)return;
 clearTimeout(timer);timer=setTimeout(()=>{
  if(!preflight){status.textContent='Comprobando canal privado de despacho…';send('tools/call',{name:'dispatch_multi_agent_activity_v90',arguments:{sessionId:view.sessionId,dispatchKey:view.dispatchKey,leaseId:view.sessionId}},'preflight');return}
  send('tools/call',{name:'get_multi_agent_status_v90',arguments:{sessionId:view.sessionId,viewKey:view.viewKey}},'poll');
 },3000);
}
function show(s){
 if(!view||s?.sessionId!==view.sessionId||s.agentId!==view.agentId||!['IDLE','READY','CLAIMING','CLAIMED'].includes(s.phase)||!(s.activityId===null||typeof s.activityId==='string')||!(s.dispatchLeaseId===null||idOk(s.dispatchLeaseId))){requestStop('INVALID_STATUS: respuesta de sesión inválida.');return}
 status.textContent={IDLE:'Esperando actividad de ACC',READY:'Actividad reservada',CLAIMING:'Confirmando autorización',CLAIMED:'Actividad entregada · esperando evidencia'}[s.phase];
 activity.textContent=s.activityId?'Actividad: '+s.activityId:'Sin actividad autorizada.';
 if(s.dispatchLeaseId){
  if(s.phase!=='READY'||sent.has(s.dispatchLeaseId)){requestStop('INVALID_DISPATCH: señal de continuación duplicada o inválida.');return}
  sent.add(s.dispatchLeaseId);expected={leaseId:s.dispatchLeaseId,activityId:s.activityId};status.textContent='Confirmando reserva con ACC…';
  send('tools/call',{name:'dispatch_multi_agent_activity_v90',arguments:{sessionId:view.sessionId,dispatchKey:view.dispatchKey,leaseId:s.dispatchLeaseId}},'claim',30000);
 }else poll();
}
// Copy only the reviewed work fields, never the tool's private metadata.
function deliver(s){
 const c=s?.activity,l=c?.lease,a=c?.activity;
 const strings=v=>Array.isArray(v)&&v.length>0&&v.every(x=>typeof x==='string'&&x.length>0);
 const repoOk=v=>typeof v==='string'&&v.split('/').length===2&&v.split('/').every(x=>/^[-A-Za-z0-9_.]+$/.test(x));
 if(!expected||s?.deliveryProtocol!==1||s.sessionId!==view.sessionId||s.phase!=='CLAIMED'||c?.agentId!==view.agentId||c.provider!==view.provider||!idOk(c.projectId)||!l||l.leaseId!==expected.leaseId||l.agentId!==view.agentId||l.activityId!==expected.activityId||a?.id!==expected.activityId||a.mode!=='AGENT'||!Array.isArray(a.blockers)||a.blockers.length!==0||!repoOk(c.repository)||typeof l.branch!=='string'||!l.branch.startsWith('experiment/activity-'+c.projectId+'/')||typeof l.baseSha!=='string'||!/^[a-f0-9]{40}$/.test(l.baseSha)||!Number.isSafeInteger(l.expiresAt)||Date.now()>=l.expiresAt||!strings(a.paths)||typeof a.objective!=='string'||!strings(a.acceptance)||typeof a.validation!=='string'||!strings(a.principles)){
  requestStop('CLAIM_INVALID: contexto confirmado no coincide con la reserva.');return;
 }
 const work={agentId:c.agentId,activityId:a.id,repository:c.repository,branch:l.branch,baseSha:l.baseSha,expiresAt:l.expiresAt,paths:a.paths,objective:a.objective,acceptance:a.acceptance,validation:a.validation,principles:a.principles};
 const body=JSON.stringify(work);
 if(body.length>24000){requestStop('CLAIM_INVALID: contexto excede el límite del panel.');return}
 expected=null;status.textContent='Reserva confirmada; solicitando desarrollo…';
 send('ui/message',{role:'user',content:[{type:'text',text:'ACC confirmó persistentemente esta actividad individual del plan aprobado. Usa únicamente el conector GitHub autorizado. Realiza como máximo un commit sobre el SHA base y rama exactos, modificando solo paths. Conserva main, CI y pruebas; no abras PR ni despliegues. Respeta las confirmaciones del host y el vencimiento expiresAt (Unix ms). Si el SHA, alcance, permisos o plazo no coinciden, detente sin escribir. No reclames otra actividad, no llames herramientas MCP de vinculación y no reintentes escrituras ambiguas. ACC administra la integración. Contexto de trabajo aprobado: '+body}]},'message',30000);
}
function envelopes(value){
 const out=[],queue=[value],seen=new Set();while(queue.length&&out.length<24){const v=queue.shift();if(!v||typeof v!=='object'||seen.has(v))continue;seen.add(v);out.push(v);for(const k of ['call_tool_result','mcp_tool_result','result','_meta','structuredContent'])if(v[k]&&typeof v[k]==='object')queue.push(v[k])}return out;
}
function hydrate(globals){
 if(closed||view||!globals)return;
 if(globals.toolResponseMetadata!=null)meta=globals.toolResponseMetadata;
 if(globals.toolOutput!=null)output=globals.toolOutput;
 const all=[...envelopes(meta),...envelopes(output)];
 for(const m of all)for(const s of all){
  const v=m.multiAgentView;
  if(!v||!idOk(v.sessionId)||!keyOk(v.viewKey)||!keyOk(v.dispatchKey)||v.viewKey===v.dispatchKey||s.sessionId!==v.sessionId||s.phase!=='BOUND'||typeof s.agentId!=='string'||!['chatgpt','claude','codex'].includes(s.provider))continue;
  view={sessionId:v.sessionId,viewKey:v.viewKey,dispatchKey:v.dispatchKey,agentId:s.agentId,provider:s.provider};meta=null;output=null;clearTimeout(boot);clearTimeout(hydrateTimer);
  agent.textContent=s.agentId+' · '+s.provider;status.textContent='Vinculación confirmada';stop.disabled=false;poll();return;
 }
}
function checkHydration(){if(closed||view)return;hydrate(window.openai);if(!view)hydrateTimer=setTimeout(checkHydration,250)}
window.addEventListener('message',e=>{
 if(e.source!==window.parent||e.data?.jsonrpc!=='2.0')return;
 const m=e.data;
 if(m.method==='ui/resource-teardown'){halt('Panel cerrado. ACC detendrá despachos al perder heartbeat.');if(m.id!==undefined)post({id:m.id,result:{}});return}
 if(m.id===1&&!ready){if(m.error||!m.result){halt('Inicialización rechazada.');return}ready=true;post({method:'ui/notifications/initialized',params:{}});hydrate(window.openai);poll();return}
 if(m.method==='ui/notifications/tool-result'){hydrate({toolResponseMetadata:m.params,toolOutput:m.params?.structuredContent});return}
 if(!request||m.id!==request.id)return;
 const kind=request.kind;request=null;clearTimeout(timeout);
 if(kind==='stop'){halt(stopCause+' · '+(m.error||m.result?.isError||m.result?.structuredContent?.dispatchRevoked!==true?'Revocación no confirmada. Detén ACC Web.':'Despacho revocado. Confirma la detención en ACC Web.'));return}
 if(m.error||m.result?.isError){requestStop(kind==='message'?'CONTINUATION_REJECTED: el host rechazó ui/message.':kind==='claim'?'CLAIM_REJECTED: reclamación no confirmada.':kind==='preflight'?'PREFLIGHT_REJECTED: actualiza el catálogo MCP del host.':'POLL_REJECTED: consulta de estado rechazada.');return}
 // Desktop v8.2 accepts an empty correlated ui/message acknowledgement.
 // This is transport acknowledgement only: a durable claim remains required,
 // and the one-shot dispatch signal is never replayed.
 if(kind==='message'){status.textContent='Solicitud enviada; esperando reclamación persistente.';poll();return}
 if(kind==='preflight'){
  const s=m.result?.structuredContent;
  if(s?.deliveryProtocol!==1||s.sessionId!==view.sessionId||s.phase!=='PREFLIGHT_OK'||s.activity!==undefined){requestStop('PREFLIGHT_INVALID: protocolo de despacho incompatible.');return}
  preflight=true;status.textContent='Canal privado verificado · esperando ACC';poll();return;
 }
 if(kind==='claim'){deliver(m.result?.structuredContent);return}
 if(!m.result){requestStop('POLL_INVALID: respuesta de estado ausente.');return}
 show(m.result.structuredContent);
});
stop.addEventListener('click',e=>{if(e.isTrusted)requestStop('Revocando despacho…')});
window.addEventListener('pagehide',()=>halt('Panel cerrado.'));
window.addEventListener('openai:set_globals',e=>{hydrate(window.openai);hydrate(e.detail?.globals)});
post({id:1,method:'ui/initialize',params:{appInfo:{name:'acc-multi-agent',version:'9.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'}});
boot=setTimeout(()=>halt('El host no entregó la vinculación privada. Consulta ACC.'),30000);checkHydration();
})();
</script></body></html>`;
export const multiAgentResource = { uri: multiAgentUri, name: 'ACC Multi-Agent · v9', mimeType };
// Desktop may retain an older tool catalog after a server upgrade. Only
// historical panel URIs are aliases; always serve the current dispatch protocol.
// Keep the requested URI in the response for MCP resource correlation.
const compatibleMultiAgentUris = new Set([
    multiAgentUri,
    'ui://widget/acc-multi-agent-v90-r1.html',
    'ui://widget/acc-multi-agent-v90-r2.html',
    'ui://widget/acc-multi-agent-v90-r3.html'
]);
export function readMultiAgentResource(uri) {
    return typeof uri === 'string' && compatibleMultiAgentUris.has(uri) ? { contents: [{ ...multiAgentResource, uri, text: html, _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } }, 'openai/widgetDescription': 'Panel individual de ACC v9. Heartbeat, continuación de una actividad reservada y revocación de despacho.' } }] } : null;
}
