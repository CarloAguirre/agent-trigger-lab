import {unifiedWorkspaceUri,unifiedExecutionUri,previousUnifiedExecutionUri,historicalUnifiedExecutionUri,priorUnifiedExecutionUri,lastUnifiedExecutionUri,receiptUnifiedExecutionUri} from '../modules/workspace/unified-tools.mjs';
import {mimeType} from './assets.mjs';
const html=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
:root{color-scheme:light dark}body{font:14px system-ui;margin:0;padding:20px;color:inherit}h2{font-size:20px;margin:12px 0}p{line-height:1.5}.card{border:1px solid #8885;border-radius:12px;padding:16px;margin-top:16px}.muted{opacity:.7}.loader{display:inline-block;width:13px;height:13px;border:2px solid #8885;border-top-color:currentColor;border-radius:50%;animation:spin 1s linear infinite;margin-right:8px}@keyframes spin{to{transform:rotate(360deg)}}[hidden]{display:none!important}
</style></head><body><header><strong>Agent Control Center</strong><p class="muted">Workspace Desktop · v8.1</p></header><main><h2>Preparando entorno de trabajo</h2><div class="card"><p id="status" role="status"><span class="loader" aria-hidden="true"></span>Esperando vinculación segura…</p><p id="detail" class="muted">No necesitas introducir otro código.</p></div><div class="card"><strong>Roadmap</strong><p class="muted">Las actividades aparecerán cuando el plan esté validado y conectado al motor de ejecución.</p></div></main><script>
(()=>{
const status=document.getElementById('status'),detail=document.getElementById('detail');
let ready=false,view=null,closed=false,seq=10,pending=null,timer=null,timeout=null,bootTimeout=null,hydrationTimer=null,version=-1;
let preloadMeta=null,preloadOutput=null;
const post=m=>window.parent.postMessage({jsonrpc:'2.0',...m},'*');
const idOk=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const keyOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function halt(message){closed=true;view=null;pending=null;clearTimeout(timer);clearTimeout(timeout);clearTimeout(bootTimeout);clearTimeout(hydrationTimer);preloadMeta=null;preloadOutput=null;status.textContent=message;detail.textContent='Consulta ACC. No se reintentará automáticamente.'}
function show(s){
 if(!view||!s||s.launchId!==view.launchId||!Number.isSafeInteger(s.version)||s.version<version||!Number.isSafeInteger(s.expiresAt)||Date.now()>=s.expiresAt||!['LINKED','PLAN_VALIDATED','RUNNING','PAUSED'].includes(s.phase)){halt('Vinculación no disponible.');return}
 version=s.version;
 const labels={LINKED:'Vinculación confirmada',PLAN_VALIDATED:'Plan validado',RUNNING:'Ejecución registrada',PAUSED:'Ejecución pausada'};
 status.textContent=labels[s.phase];detail.textContent=s.phase==='LINKED'?'Esperando planificación y conexión al motor. No se ha iniciado desarrollo.':'Estado confirmado por ACC.';
}
function schedule(){if(!ready||!view||closed||pending)return;clearTimeout(timer);timer=setTimeout(()=>{if(closed||!view)return;pending=++seq;timeout=setTimeout(()=>halt('Sin respuesta del host.'),15000);post({id:pending,method:'tools/call',params:{name:'get_unified_workspace_status_v81',arguments:{launchId:view.launchId,viewKey:view.viewKey}}})},5000)}
function accept(result){
 const meta=result?._meta?.unifiedView,s=result?.structuredContent;
 if(closed||view||!meta||!idOk(meta.launchId)||!keyOk(meta.viewKey)||s?.launchId!==meta.launchId||!idOk(s.projectId)||!Number.isSafeInteger(s.version)||s.version<0||!Number.isSafeInteger(s.expiresAt)||Date.now()>=s.expiresAt||!['LINKED','PLAN_VALIDATED','RUNNING','PAUSED'].includes(s.phase))return;
 view={launchId:meta.launchId,viewKey:meta.viewKey};clearTimeout(bootTimeout);clearTimeout(hydrationTimer);preloadMeta=null;preloadOutput=null;show(s);schedule();
}
// Host globals can arrive in separate notifications or inside the canonical
// MCP result envelopes. Never derive a capability from a project id or tool
// input; a valid, private viewKey and matching status are both required.
function envelopes(value){
 const out=[],queue=[value],seen=new Set();
 while(queue.length&&out.length<24){
  const v=queue.shift();
  if(!v||typeof v!=='object'||seen.has(v))continue;
  seen.add(v);out.push(v);
  for(const k of ['call_tool_result','mcp_tool_result','result','_meta','structuredContent'])if(v[k]&&typeof v[k]==='object')queue.push(v[k]);
 }
 return out;
}
function hydrate(globals){
 if(closed||view||!globals)return;
 if(globals.toolResponseMetadata!==undefined&&globals.toolResponseMetadata!==null)preloadMeta=globals.toolResponseMetadata;
 if(globals.toolOutput!==undefined&&globals.toolOutput!==null)preloadOutput=globals.toolOutput;
 const all=[...envelopes(preloadMeta),...envelopes(preloadOutput)];
 const metas=all.filter(v=>idOk(v.unifiedView?.launchId)&&keyOk(v.unifiedView?.viewKey));
 const statuses=all.filter(v=>idOk(v.launchId)&&idOk(v.projectId)&&Number.isSafeInteger(v.version)).sort((a,b)=>b.version-a.version);
 for(const m of metas)for(const state of statuses){
  accept({_meta:m,structuredContent:state});
  if(view||closed)return;
 }
}
function checkHydration(){
 if(closed||view)return;
 hydrate(window.openai);
 if(!closed&&!view)hydrationTimer=setTimeout(checkHydration,250);
}
window.addEventListener('message',e=>{
 if(e.source!==window.parent||e.data?.jsonrpc!=='2.0')return;
 const m=e.data;
 if(m.method==='ui/resource-teardown'){halt('Workspace cerrado.');if(m.id!==undefined)post({id:m.id,result:{}});return}
 if(m.id===1&&!ready){if(m.error||!m.result){halt('Inicialización rechazada.');return}ready=true;post({method:'ui/notifications/initialized',params:{}});hydrate(window.openai);schedule();return}
 if(m.method==='ui/notifications/tool-result'){accept(m.params);if(!view)hydrate({toolResponseMetadata:m.params,toolOutput:m.params?.structuredContent});return}
 if(pending!==null&&m.id===pending){pending=null;clearTimeout(timeout);if(m.error||m.result?.isError){halt('Sesión no disponible.');return}show(m.result?.structuredContent);schedule()}
});
window.addEventListener('pagehide',()=>halt('Workspace cerrado.'));
post({id:1,method:'ui/initialize',params:{appInfo:{name:'agent-control-workspace',version:'8.1.0'},appCapabilities:{},protocolVersion:'2026-01-26'}});
// Bounded, local-only hydration checks. No tool invocation until the host
// provides the matching private capability. No automatic re-link.
bootTimeout=setTimeout(()=>{if(!view)halt('El host no entregó la vinculación del workspace.')},30000);
window.addEventListener('openai:set_globals',e=>{hydrate(window.openai);hydrate(e.detail?.globals)});
checkHydration();
})();
</script></body></html>`;
const executionHtml=html
 .replace('Workspace Desktop · v8.1','Workspace Desktop · v8.2 · r7')
 .replace('<h2>Preparando entorno de trabajo</h2>','<h2 id="heading">Preparando entorno de trabajo</h2><button id="stop" disabled type="button">Stop</button><p id="progress" class="muted"></p>')
 .replace('<p class="muted">Las actividades aparecerán cuando el plan esté validado y conectado al motor de ejecución.</p>','<div id="roadmap"><p class="muted">Esperando el plan validado y el runner.</p></div>')
 .replace('</style>','button{font:inherit;padding:7px 12px;border:1px solid #8885;border-radius:7px;background:transparent;color:inherit}details{border-top:1px solid #8885;padding:12px 0}summary{cursor:pointer;font-weight:600;overflow-wrap:anywhere}details p{font-size:12px;overflow-wrap:anywhere;margin:6px 0}</style>')
 .replace("const post=m=>window.parent.postMessage({jsonrpc:'2.0',...m},'*');",()=> "const post=m=>window.parent.postMessage({jsonrpc:'2.0',...m},'*');\n"+"const roadmap=document.getElementById('roadmap'),stop=document.getElementById('stop'),heading=document.getElementById('heading'),progress=document.getElementById('progress');\nconst sent=new Set();let messageId=null,messageTimer=null,ackTimer=null,stopId=null,claimId=null,claimActivity=null,probeId=null,awaitingReceipt=null,verified=false,stopReason='STOP_MANUAL';\nconst labels={VERIFIED:'CI aprobado',ACCEPTED:'Aceptada',PENDING:'Pendiente',WAITING_COMMIT:'Esperando commit verificable',WAITING_CI:'Verificando CI',PREPARING:'Preparando',HUMAN_REQUIRED:'Requiere validación humana',CI_FAILED:'CI fallido',BLOCKED:'Bloqueado',STOPPED:'Detenido',EXPIRED:'Vencido',INTERRUPTED:'Interrumpido',PROJECT_COMPLETED:'Proyecto completado',NEXT_READY:'Siguiente actividad'};\nfunction node(tag,text){const e=document.createElement(tag);e.textContent=text;return e}\nfunction render(meta){\n const v=meta?.workspace;\n if(v?.schema!==1||!Array.isArray(v.activities)||v.projectId!==view?.projectId)return;\n heading.textContent=v.name||'Proyecto vinculado';\n const agents=v.activities.filter(a=>a.mode==='AGENT'),done=agents.filter(a=>a.phase==='VERIFIED').length;\n progress.textContent=done+' / '+agents.length+' actividades de agente verificadas'+(agents.some(a=>a.localCd)?' · CD local '+agents.filter(a=>a.localCd==='PASS').length+'/'+agents.length:'');\n status.textContent=labels[v.phase]||v.phase;detail.textContent=v.repository+' · '+v.branch;\n const expanded=new Set(Array.from(roadmap.querySelectorAll('details[open]')).map(e=>e.dataset.activity));\n const items=v.activities.map(a=>{\n  const e=node('details','');e.dataset.activity=a.id;e.open=expanded.has(a.id);\n  const summary=node('summary',a.wbs+' · '+a.title+' — '+(labels[a.phase]||a.phase));\n  e.append(summary,node('p',a.mode==='AGENT'?'Agente':'Aceptación humana / externa'));\n  const info=meta.details?.activities?.find(x=>x.id===a.id);\n  if(info){const p=info.plan;e.append(node('p',p.objective),node('p','Validación: '+p.validation),node('p','Archivos: '+(p.paths.join(', ')||'Sin escritura')),node('p','Dependencias: '+(p.dependencies.join(', ')||'Ninguna')));for(const c of p.acceptance)e.append(node('p','• '+c));}\n  if(a.localCd)e.append(node('p','CD local: '+({PENDING:'En validación',PASS:'Aprobado',FAIL:'Fallido',UNAVAILABLE:'No disponible'}[a.localCd]||a.localCd)));if(a.commit)e.append(node('p','Commit: '+a.commit.slice(0,7)));if(a.runId)e.append(node('p','CI: '+a.runId));return e;\n });\n roadmap.replaceChildren(...items);\n}\nfunction requestStop(message){\n if(closed||!view||stopId!==null)return;\n stopReason=message;clearTimeout(timer);clearTimeout(timeout);clearTimeout(messageTimer);clearTimeout(ackTimer);pending=null;messageId=null;claimId=null;claimActivity=null;probeId=null;awaitingReceipt=null;\n stop.disabled=true;status.textContent=message;stopId=++seq;\n timeout=setTimeout(()=>halt(stopReason+' · Revocación no confirmada. Consulta ACC.'),15000);\n try{post({id:stopId,method:'tools/call',params:{name:'stop_unified_execution_v81',arguments:{launchId:view.launchId,viewKey:view.viewKey}}})}catch{halt(stopReason+' · Revocación no confirmada. Consulta ACC.')}\n}\nfunction preflight(){\n if(closed||!ready||!view||verified||probeId!==null||stopId!==null)return;\n probeId=++seq;status.textContent='Verificando canal privado de entrega…';\n timeout=setTimeout(()=>requestStop('PREFLIGHT_TIMEOUT: no se confirmó el canal privado.'),15000);\n post({id:probeId,method:'tools/call',params:{name:'claim_unified_panel_activity_v81',arguments:{launchId:view.launchId,viewKey:view.viewKey,activityId:view.launchId}}});\n}\nfunction requestNext(id){\n if(closed||!verified||!ready||!view||messageId!==null||awaitingReceipt!==null||claimId!==null||stopId!==null||typeof id!=='string'||!id||id.length>200||sent.has(id))return;\n sent.add(id);claimActivity=id;claimId=++seq;status.textContent='Recuperando actividad autorizada…';\n clearTimeout(timer);timeout=setTimeout(()=>requestStop('CLAIM_TIMEOUT: entrega privada no confirmada.'),30000);\n post({id:claimId,method:'tools/call',params:{name:'claim_unified_panel_activity_v81',arguments:{launchId:view.launchId,viewKey:view.viewKey,activityId:id}}});\n}\nfunction hostDiagnostic(m){\n const e=m?.error,r=m?.result,code=Number.isSafeInteger(e?.code)?String(e.code):r?.isError===true?'isError':'unknown';\n const raw=typeof e?.message==='string'?e.message:Array.isArray(r?.content)?r.content.filter(x=>x?.type==='text'&&typeof x.text==='string').map(x=>x.text).join(' '):'';\n const msg=raw.slice(0,2048).toLowerCase();\n const reason=/busy|in.progress|already.running|active.turn|ongoing|generat|turn.*running/.test(msg)?'turno ocupado':/permission|denied|declin|consent|forbidden|approv|user.reject/.test(msg)?'permiso o aprobación':/unsupported|not.supported|unknown.method|method.not.found/.test(msg)?'método no compatible':/invalid.param|invalid.request|schema|malformed/.test(msg)?'parámetros rechazados':/rate.limit|too.many/.test(msg)?'límite del host':/conversation|thread|session/.test(msg)?'conversación o sesión':/timeout|timed.out/.test(msg)?'tiempo de espera': 'motivo no clasificado';\n return 'ui/message · código '+code+' · '+reason;\n}\nfunction deliver(m){\n const s=m?.structuredContent,code=m?._meta?.unifiedOffer?.code;\n if(!view||s?.phase!=='OFFERED'||s.launchId!==view.launchId||s.activityId!==claimActivity||!keyOk(code)||!Number.isSafeInteger(s.expiresAt)||Date.now()>=s.expiresAt){requestStop('CLAIM_INVALID: autorización de entrega incompatible.');return}\n awaitingReceipt=claimActivity;claimActivity=null;messageId=++seq;status.textContent='Enviando encargo; esperando recuperación por el modelo…';\n messageTimer=setTimeout(()=>requestStop('MODEL_RECEIPT_TIMEOUT: no se confirmó recuperación del contexto.'),Math.min(90000,s.expiresAt-Date.now()));\n const prompt='ENCARGO DE DESARROLLO ACC. Recupera ahora exclusivamente la actividad '+awaitingReceipt+' mediante get_unified_next_activity_v81 con launchId '+view.launchId+' y planningKey '+code+' (código de un solo uso de esta actividad, no la clave anterior). Si READY, usa GitHub ahora para realizar el único commit autorizado sobre el SHA y rama devueltos, solo paths exactos. Conserva main, CI y pruebas. Respeta confirmaciones y vigencia. No despliegues ni planifiques otra vez. Informa el SHA o el impedimento concreto. ACC continuará tras CI/CD.';\n // Restore the exact v7.2.2 / successful Desktop probe wire shape.\n // A normal request stays exclusive until the correlated host response.\n ackTimer=setTimeout(()=>requestStop('CONTINUATION_TIMEOUT: ui/message sin respuesta correlacionada.'),30000);\n try{post({id:messageId,method:'ui/message',params:{role:'user',content:[{type:'text',text:prompt}]}})}catch{requestStop('CONTINUATION_TRANSPORT_ERROR: no se confirmó el envío de ui/message.')}\n}\nstop.addEventListener('click',e=>{if(e.isTrusted)requestStop('STOP_MANUAL: detención solicitada.')});\n")
 .replace("function halt(message){closed=true;","function halt(message){clearTimeout(messageTimer);clearTimeout(ackTimer);claimId=null;claimActivity=null;messageId=null;probeId=null;stop.disabled=true;closed=true;")
 .replace("if(!ready||!view||closed||pending)return;","if(!ready||!view||closed||pending||messageId!==null||claimId!==null||probeId!==null||stopId!==null)return;if(!verified){preflight();return}")
 .replace("timeout=setTimeout(()=>halt('Sin respuesta del host.'),15000)","timeout=setTimeout(()=>requestStop('STATUS_TIMEOUT: consulta de estado no confirmada.'),15000)")
 .replace("view={launchId:meta.launchId,viewKey:meta.viewKey};","view={launchId:meta.launchId,viewKey:meta.viewKey,projectId:s.projectId};stop.disabled=false;")
 .replace("if(pending!==null&&m.id===pending){pending=null;clearTimeout(timeout);if(m.error||m.result?.isError){halt('Sesión no disponible.');return}show(m.result?.structuredContent);schedule()}","if(stopId!==null&&m.id===stopId){clearTimeout(timeout);halt(stopReason+(m.error||m.result?.isError||m.result?.structuredContent?.phase!=='STOPPED'?' · Revocación no confirmada.':' · Sesión detenida.'));return}if(probeId!==null&&m.id===probeId){probeId=null;clearTimeout(timeout);if(m.error||m.result?.isError||m.result?.structuredContent?.phase!=='PANEL_READY'||m.result?.structuredContent?.launchId!==view?.launchId){requestStop('PREFLIGHT_REJECTED: canal privado incompatible.');return}verified=true;status.textContent='Canal privado comprobado';schedule();return}if(claimId!==null&&m.id===claimId){claimId=null;clearTimeout(timeout);if(m.error||m.result?.isError){requestStop('CLAIM_REJECTED: el host rechazó la entrega privada.');return}deliver(m.result);return}if(messageId!==null&&m.id===messageId){messageId=null;clearTimeout(ackTimer);if(m.error||m.result?.isError){requestStop('CONTINUATION_REJECTED: '+hostDiagnostic(m));return}status.textContent='Mensaje aceptado; esperando recepción por el modelo.';schedule();return}if(pending!==null&&m.id===pending){pending=null;clearTimeout(timeout);if(m.error||m.result?.isError){requestStop('STATUS_REJECTED: el host rechazó la consulta de estado.');return}const s=m.result?.structuredContent,meta=m.result?._meta?.unifiedExecution;if(s?.phase==='STOPPED'&&meta){render(meta);closed=true;stop.disabled=true;clearTimeout(timer);clearTimeout(messageTimer);return}show(s);if(closed)return;if(meta){render(meta);if(awaitingReceipt&&meta.delivery?.activityId===awaitingReceipt){if(meta.delivery.phase==='CLAIMED'){awaitingReceipt=null;messageId=null;clearTimeout(messageTimer);status.textContent='Contexto recuperado por el modelo · esperando commit verificable'}else if(meta.delivery.phase==='EXPIRED'){requestStop('MODEL_RECEIPT_TIMEOUT: autorización de entrega vencida.');return}}requestNext(meta.readyActivityId)}schedule()}")
;
export const unifiedWorkspaceResource={uri:unifiedWorkspaceUri,name:'Agent Control Workspace v8.1',mimeType};
export const unifiedExecutionResource={uri:unifiedExecutionUri,name:'Agent Control Execution v8.1',mimeType};
export function readUnifiedWorkspace(uri:unknown,execution=false){
 const expected=execution?unifiedExecutionUri:unifiedWorkspaceUri;
 // Compatibility alias for cached execution catalog; not available in preview.
 const resolved=uri===expected?expected:execution&&(uri===previousUnifiedExecutionUri||uri===historicalUnifiedExecutionUri||uri===priorUnifiedExecutionUri||uri===lastUnifiedExecutionUri||uri===receiptUnifiedExecutionUri)?uri:null;
 return resolved?{contents:[{uri:resolved,mimeType,text:execution?executionHtml:html,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}},'openai/widgetDescription':execution?'Workspace de ejecución unificada con roadmap y control de sesión.':'Workspace de vinculación y estado de ACC. Sin despacho automático en esta etapa.'}}]}:null;
}
