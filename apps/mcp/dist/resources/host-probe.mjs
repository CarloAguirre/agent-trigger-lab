import { hostProbeUri } from '../modules/workspace/host-probe.mjs';
import { mimeType } from './assets.mjs';
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>body{font:15px system-ui;padding:18px;color-scheme:light dark}p{line-height:1.5}</style></head><body><h2>ACC · Diagnóstico de host · r3</h2><p id="status" role="status">Esperando metadata privada…</p><p>No accede a repositorios ni autoriza desarrollo. No envíes el eco manualmente durante la prueba.</p><script>
(()=>{
 const status=document.getElementById('status'),post=m=>window.parent.postMessage({jsonrpc:'2.0',...m},'*');
 let ready=false,closed=false,view=null,output=null,metadata=null,timer=null,timeout=null,seq=10,pending=null;
 const idOk=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v),keyOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const watchdog=setTimeout(()=>halt('Diagnóstico expirado o metadata privada no disponible.'),120000);
 function halt(text){closed=true;clearTimeout(watchdog);clearTimeout(timer);clearTimeout(timeout);view=null;output=null;metadata=null;pending=null;status.textContent=text}
 function call(method,params,kind){const id=++seq;pending={id,kind};clearTimeout(timeout);timeout=setTimeout(()=>halt('Respuesta no confirmada; diagnóstico inconcluso.'),kind==='message'?30000:15000);post({id,method,params})}
 function ask(){if(!ready||!view||closed||pending)return;clearTimeout(timer);timer=setTimeout(()=>call('tools/call',{name:'poll_acc_host_probe_v91',arguments:view},'challenge'),3000)}
 function poll(){if(closed||!view)return;timer=setTimeout(()=>call('tools/call',{name:'status_acc_host_probe_v91',arguments:view},'status'),3000)}
 function unwrap(value){const q=[value],out=[],seen=new Set();while(q.length&&out.length<24){const v=q.shift();if(!v||typeof v!=='object'||seen.has(v))continue;seen.add(v);out.push(v);for(const k of ['_meta','structuredContent','result','call_tool_result','mcp_tool_result'])if(v[k])q.push(v[k])}return out}
 function hydrate(o,m){if(closed||view)return;if(o)output=o;if(m)metadata=m;const all=[...unwrap(output),...unwrap(metadata)];
  for(const a of all)for(const b of all){const v=a.hostProbeView;if(v&&idOk(v.probeId)&&keyOk(v.viewKey)&&b.probeId===v.probeId&&b.phase==='BOUND'){view={probeId:v.probeId,viewKey:v.viewKey};output=null;metadata=null;status.textContent='Panel vinculado. Iniciando prueba automática…';ask();return}}
 }
 window.addEventListener('message',e=>{
  if(e.source!==window.parent||e.data?.jsonrpc!=='2.0'||closed)return;const m=e.data;
  if(m.method==='ui/resource-teardown'){halt('Panel cerrado.');if(m.id!==undefined)post({id:m.id,result:{}});return}
  if(m.id===1&&!ready){if(m.error||!m.result){halt('Host rechazó inicialización.');return}ready=true;post({method:'ui/notifications/initialized',params:{}});hydrate(window.openai?.toolOutput,window.openai?.toolResponseMetadata);ask();return}
  if(m.method==='ui/notifications/tool-result'){hydrate(m.params?.structuredContent,m.params);return}
  if(!pending||m.id!==pending.id)return;const kind=pending.kind;pending=null;clearTimeout(timeout);
  if(m.error||m.result?.isError){halt(kind==='message'?'CONTINUATION_REJECTED: host rechazó ui/message.':'Host rechazó la operación.');return}
  if(kind!=='message'&&!m.result){halt('Respuesta de diagnóstico ausente.');return}
  const s=m.result?.structuredContent;
  if(kind==='challenge'){
   if(!s||typeof s!=='object'){halt('PROBE_PAYLOAD_MISSING: respuesta estructurada ausente (r3).');return}
   if(s.diagnosticProtocol!==3){halt('PROBE_PROTOCOL_MISMATCH: el servidor o el catálogo no corresponde a r3.');return}
   if(s.probeId!==view.probeId){halt('PROBE_ID_MISMATCH: identificador de respuesta distinto o ausente.');return}
   if(!Number.isSafeInteger(s.challenge)||s.challenge<100000||s.challenge>999999){halt('PROBE_SAMPLE_INVALID: valor público numérico inválido (r3).');return}
   status.textContent='Desafío recibido. Probando ui/message…';
   call('ui/message',{role:'user',content:[{type:'text',text:'Prueba ACC sin desarrollo: llama echo_acc_host_probe_v91 con probeId '+view.probeId+' y challenge (número público de prueba) '+s.challenge+'. No uses GitHub, no muestres credenciales, no ejecutes actividades.'}]},'message');return;
  }
  if(kind==='message'){status.textContent='Mensaje aceptado por el host; esperando eco del modelo.';poll();return}
  if(s?.probeId!==view.probeId){halt('Estado inválido.');return}
  if(s.phase==='ECHOED'){halt('Eco observado. Verifica que ocurrió sin intervención humana.');return}
  if(s.phase!=='CHALLENGED'){halt('Diagnóstico inconcluso.');return}poll();
 });
 window.addEventListener('openai:set_globals',e=>{hydrate(window.openai?.toolOutput,window.openai?.toolResponseMetadata);hydrate(e.detail?.globals?.toolOutput,e.detail?.globals?.toolResponseMetadata)});
 window.addEventListener('pagehide',()=>halt('Panel cerrado.'));
 post({id:1,method:'ui/initialize',params:{appInfo:{name:'acc-host-probe',version:'9.1.0'},appCapabilities:{},protocolVersion:'2026-01-26'}});
 hydrate(window.openai?.toolOutput,window.openai?.toolResponseMetadata);
})();
</script></body></html>`;
export const hostProbeResource = { uri: hostProbeUri, name: 'ACC Host Probe · v9.1', mimeType };
export function readHostProbeResource(uri) { return uri === hostProbeUri ? { contents: [{ ...hostProbeResource, text: html, _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } } } }] } : null; }
