import {unifiedWorkspaceUri} from '../modules/workspace/unified-tools.mjs';
import {mimeType} from './assets.mjs';
const html=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
:root{color-scheme:light dark}body{font:14px system-ui;margin:0;padding:20px;color:inherit}h2{font-size:20px;margin:12px 0}p{line-height:1.5}.card{border:1px solid #8885;border-radius:12px;padding:16px;margin-top:16px}.muted{opacity:.7}.loader{display:inline-block;width:13px;height:13px;border:2px solid #8885;border-top-color:currentColor;border-radius:50%;animation:spin 1s linear infinite;margin-right:8px}@keyframes spin{to{transform:rotate(360deg)}}[hidden]{display:none!important}
</style></head><body><header><strong>Agent Control Center</strong><p class="muted">Workspace Desktop · v8.1</p></header><main><h2>Preparando entorno de trabajo</h2><div class="card"><p id="status" role="status"><span class="loader" aria-hidden="true"></span>Esperando vinculación segura…</p><p id="detail" class="muted">No necesitas introducir otro código.</p></div><div class="card"><strong>Roadmap</strong><p class="muted">Las actividades aparecerán cuando el plan esté validado y conectado al motor de ejecución.</p></div></main><script>
(()=>{
const status=document.getElementById('status'),detail=document.getElementById('detail');
let ready=false,view=null,closed=false,seq=10,pending=null,timer=null,timeout=null,bootTimeout=null,version=-1;
const post=m=>window.parent.postMessage({jsonrpc:'2.0',...m},'*');
const idOk=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const keyOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function halt(message){closed=true;view=null;pending=null;clearTimeout(timer);clearTimeout(timeout);clearTimeout(bootTimeout);status.textContent=message;detail.textContent='Consulta ACC. No se reintentará automáticamente.'}
function show(s){
 if(!view||!s||s.launchId!==view.launchId||!Number.isSafeInteger(s.version)||s.version<version||!Number.isSafeInteger(s.expiresAt)||Date.now()>=s.expiresAt||!['LINKED','PLAN_VALIDATED','RUNNING','PAUSED'].includes(s.phase)){halt('Vinculación no disponible.');return}
 version=s.version;
 const labels={LINKED:'Vinculación confirmada',PLAN_VALIDATED:'Plan validado',RUNNING:'Ejecución registrada',PAUSED:'Ejecución pausada'};
 status.textContent=labels[s.phase];detail.textContent=s.phase==='LINKED'?'Esperando planificación y conexión al motor. No se ha iniciado desarrollo.':'Estado confirmado por ACC.';
}
function schedule(){if(!ready||!view||closed||pending)return;clearTimeout(timer);timer=setTimeout(()=>{if(closed||!view)return;pending=++seq;timeout=setTimeout(()=>halt('Sin respuesta del host.'),15000);post({id:pending,method:'tools/call',params:{name:'get_unified_workspace_status_v81',arguments:{launchId:view.launchId,viewKey:view.viewKey}}})},5000)}
function accept(result){
 const meta=result?._meta?.unifiedView,s=result?.structuredContent;
 if(closed||view||!meta||!idOk(meta.launchId)||!keyOk(meta.viewKey)||s?.launchId!==meta.launchId||s.phase!=='LINKED')return;
 view={launchId:meta.launchId,viewKey:meta.viewKey};clearTimeout(bootTimeout);show(s);schedule();
}
window.addEventListener('message',e=>{
 if(e.source!==window.parent||e.data?.jsonrpc!=='2.0')return;
 const m=e.data;
 if(m.method==='ui/resource-teardown'){halt('Workspace cerrado.');if(m.id!==undefined)post({id:m.id,result:{}});return}
 if(m.id===1&&!ready){if(m.error||!m.result){halt('Inicialización rechazada.');return}ready=true;post({method:'ui/notifications/initialized',params:{}});schedule();return}
 if(m.method==='ui/notifications/tool-result'){accept(m.params);return}
 if(pending!==null&&m.id===pending){pending=null;clearTimeout(timeout);if(m.error||m.result?.isError){halt('Sesión no disponible.');return}show(m.result?.structuredContent);schedule()}
});
window.addEventListener('pagehide',()=>halt('Workspace cerrado.'));
post({id:1,method:'ui/initialize',params:{appInfo:{name:'agent-control-workspace',version:'8.1.0'},appCapabilities:{},protocolVersion:'2026-01-26'}});
// Compatibility fallback for ChatGPT hosts that preload tool results.
function hydrate(globals){
 const preload=globals?.toolResponseMetadata,output=globals?.toolOutput;
 for(const envelope of [preload,preload?.call_tool_result,preload?.mcp_tool_result]){
  if(envelope)accept({...envelope,_meta:envelope._meta??envelope,structuredContent:envelope.structuredContent??output});
 }
}
bootTimeout=setTimeout(()=>{if(!view)halt('El host no entregó la vinculación del workspace.')},30000);
window.addEventListener('openai:set_globals',e=>hydrate(e.detail?.globals));
hydrate(window.openai);
})();
</script></body></html>`;
export const unifiedWorkspaceResource={uri:unifiedWorkspaceUri,name:'Agent Control Workspace v8.1',mimeType};
export function readUnifiedWorkspace(uri:unknown){
 return uri===unifiedWorkspaceUri?{contents:[{uri:unifiedWorkspaceUri,mimeType,text:html,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}},'openai/widgetDescription':'Workspace de vinculación y estado de ACC. Sin despacho automático en esta etapa.'}}]}:null;
}
