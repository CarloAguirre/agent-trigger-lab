import http from 'node:http';
import {createPlanningBridge} from './planning-bridge.mjs';
import {createActivityBridge} from './activity-bridge.mjs';
import {MAX_WORKSPACE_DETAILS_BYTES} from '@agent/contracts/workspace-details';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { normalizeReport, validRunId } from '../../../src/ci-report.mjs';
import {load as loadRepairState,publicState as publicRepairState} from '../../../src/repair-v61.mjs';
import {taskId as validTaskV62,publicState as publicRepairV62} from '../../../src/repair-v62.mjs';
import {homedir} from 'node:os';
import {join} from 'node:path';

import {uri,widget,probeUri,probeHtml,eventProbeUri,eventProbeHtml,persistenceUri,persistenceHtml,persistencePhases,ciUri,ciHtml,projectRunnerUri,projectRunnerHtml,conversationPanelUri,conversationPanelHtml,runnerUri,runnerHtml,workspaceUri,workspaceHtml,detailWorkspaceUri,detailWorkspaceHtml,mimeType} from './resources/assets.mjs';
import {tools} from './protocol/catalog.mjs';
const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
async function readJson(req,limit=4096) {
  let body = ''; for await (const chunk of req) { body += chunk; if (Buffer.byteLength(body) > limit) throw new Error('body too large'); }
  return JSON.parse(body || '{}');
}
export function createLab({log = console.log} = {}) {
  const planningBridge=createPlanningBridge();const activityBridge=createActivityBridge();
  let report = null;
  const ciReports = new Map();
  const mcp = http.createServer(async (req, res) => {
    if (req.url === '/health' && req.method === 'GET') return json(res, 200, { ok: true });
    if (req.url !== '/mcp') return json(res, 404, { error: 'not found' });
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(res, 405, { error: 'POST only; no SSE stream' }); }
    let msg; try { msg = await readJson(req,150000); } catch { return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } });
    if(Buffer.byteLength(JSON.stringify(msg))>4096&&!(msg.method==='tools/call'&&['submit_taskflow_plan_v67','submit_project_plan_v7'].includes(msg.params?.name)))return json(res,400,{jsonrpc:'2.0',id:msg.id??null,error:{code:-32600,message:'Request too large'}});
    if (msg.id === undefined) { res.writeHead(202); return res.end(); }
    const result = value => json(res, 200, { jsonrpc: '2.0', id: msg.id, result: value });
    const error = (code, message) => json(res, 200, { jsonrpc: '2.0', id: msg.id, error: { code, message } });
    switch (msg.method) {
      case 'initialize': return result({ protocolVersion: versions.includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : versions[0], serverInfo: { name: 'agent-trigger-lab', version: '0.1.0' }, capabilities: { tools: {}, resources: {} } });
      case 'ping': return result({});
      case 'tools/list': return result({ tools });
      case 'resources/list': return result({ resources: [{uri:detailWorkspaceUri,name:'Agent Control Workspace v7.4',mimeType},{uri:workspaceUri,name:'Agent Control Workspace',mimeType},{uri:conversationPanelUri,name:'Agent Control Center conversation panel',mimeType},{uri:projectRunnerUri,name:'Project execution control',mimeType},{uri:runnerUri,name:'TaskFlow execution control',mimeType},{ uri, name: 'Trigger lab', mimeType }, { uri: probeUri, name: 'Render probe', mimeType }, { uri: eventProbeUri, name: 'Event probe v3', mimeType }, { uri: persistenceUri, name: 'Persistence probe v4', mimeType }, { uri: ciUri, name: 'CI probe v5', mimeType }] });
      case 'resources/templates/list': return result({ resourceTemplates: [] });
      case 'resources/read': if(msg.params?.uri===detailWorkspaceUri)return result({contents:[{uri:detailWorkspaceUri,mimeType,text:detailWorkspaceHtml,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}},'openai/widgetDescription':'Workspace Desktop con detalle de actividades del plan autorizado.'}}]}); if(msg.params?.uri===workspaceUri)return result({contents:[{uri:workspaceUri,mimeType,text:workspaceHtml,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}},'openai/widgetDescription':'Workspace Desktop con estado y roadmap del proyecto autorizado.'}}]}); if(msg.params?.uri===conversationPanelUri)return result({contents:[{uri:conversationPanelUri,mimeType,text:conversationPanelHtml,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}},'openai/widgetDescription':'Panel de conversación experimental; requiere autorización explícita y código para ejecutar.'}}]}); if(msg.params?.uri===projectRunnerUri)return result({contents:[{uri:projectRunnerUri,mimeType,text:projectRunnerHtml,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}]}); if(msg.params?.uri===runnerUri)return result({contents:[{uri:runnerUri,mimeType,text:runnerHtml,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}]}); if (msg.params?.uri === ciUri) return result({contents:[{uri:ciUri,mimeType,text:ciHtml}]}); if (msg.params?.uri === persistenceUri) return result({ contents: [{ uri: persistenceUri, mimeType, text: persistenceHtml }] }); if (msg.params?.uri === eventProbeUri) return result({ contents: [{ uri: eventProbeUri, mimeType, text: eventProbeHtml }] }); if (msg.params?.uri === probeUri) return result({ contents: [{ uri: probeUri, mimeType, text: probeHtml }] }); return msg.params?.uri === uri ? result({ contents: [{ uri, mimeType, text: widget, _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } }, 'openai/widgetDescription': 'Panel de prueba de eventos sintéticos de CI' } }] }) : error(-32602, 'Unknown resource');
      case 'tools/call': {
        if (!tools.some(t => t.name === msg.params?.name)) return error(-32602, 'Unknown tool');
        const args = msg.params?.arguments ?? {};
        if(['control_taskflow_session_v6102','control_project_session_v7'].includes(msg.params?.name)){
          try{const payload=activityBridge.sessionCall(args,msg.params.name==='control_project_session_v7'?2:1);return result({content:[{type:'text',text:'Estado de la sesión de ejecución.'}],structuredContent:payload})}catch{return result({isError:true,content:[{type:'text',text:'Sesión no disponible. No reintentar automáticamente.'}]})}
        }
        if(['get_taskflow_activity_v68','get_project_activity_v7'].includes(msg.params?.name)){
          try{if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==1||!Object.hasOwn(args,'ticket'))throw Error('Invalid arguments');const payload=activityBridge.claim(args.ticket,msg.params.name==='get_project_activity_v7'?2:1);return result({content:[{type:'text',text:msg.params.name==='get_project_activity_v7'?'Contexto de actividad autorizado en structuredContent.':JSON.stringify(payload)}],structuredContent:payload})}catch{return result({isError:true,content:[{type:'text',text:'Actividad no disponible. No reintentar automáticamente.'}]})}
        }
        if(['get_taskflow_plan_context_v67','submit_taskflow_plan_v67','get_project_plan_context_v7','submit_project_plan_v7'].includes(msg.params?.name)){
          try{
            const claim=msg.params.name.startsWith('get_'),protocol=msg.params.name.endsWith('_v7')?2:1;
            if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==(claim?1:2)||!Object.hasOwn(args,'ticket')||(!claim&&!Object.hasOwn(args,'proposal')))throw Error('Invalid arguments');
            const payload=claim?planningBridge.claim(args.ticket,protocol):planningBridge.submit(args.ticket,args.proposal,protocol);
            return result({content:[{type:'text',text:protocol===2?(claim?'Contexto de planificación en structuredContent.':'Propuesta recibida. Requiere revisión local. Si el usuario lo solicitó, muestra el Runner con open_project_runner_v7; no autorices ejecución.') :JSON.stringify(payload)}],structuredContent:payload});
          }catch{return result({isError:true,content:[{type:'text',text:'Solicitud no disponible o propuesta rechazada. No reintentar automáticamente.'}]})}
        }
        if (msg.params?.name === 'get_repair_v62') {
          if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length!==1 || !validTaskV62(args.taskId)) return error(-32602,'Invalid task ID');
          let state=null;
          try { const raw=readFileSync(join(homedir(),'.agent-trigger-lab','v62',args.taskId+'.json')); if(raw.length>1048576) throw Error('State too large'); const stored=JSON.parse(raw.toString('utf8')); if(stored.task?.id!==args.taskId) throw Error('Task mismatch'); state=publicRepairV62(stored); } catch(e) { if(e.code!=='ENOENT')return error(-32603,'Local state unavailable'); }
          return result({content:[{type:'text',text:state?JSON.stringify(state):'Tarea v6.2 no iniciada.'}],structuredContent:{state}});
        }
        if (msg.params?.name === 'get_ci_report_v5') {
          if (!args || typeof args!=='object' || Array.isArray(args) || Object.keys(args).length!==1 || !validRunId(args.runId)) return error(-32602,'Invalid run ID');
          const ciReport=ciReports.get(args.runId)??null;
          return result({content:[{type:'text',text:ciReport?JSON.stringify(ciReport):'Reporte CI todavía no disponible.'}],structuredContent:{report:ciReport}});
        }
        if (msg.params?.name === 'persistence_probe_ping') {
          if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length !== 2 || typeof args.runId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(args.runId) || !persistencePhases.includes(args.phase)) return error(-32602, 'Invalid diagnostic signal');
          const signal = {runId:args.runId,phase:args.phase,serverTime:new Date().toISOString()};
          log('[PERSISTENCE-V4] '+JSON.stringify(signal));
          return result({content:[{type:'text',text:JSON.stringify(signal)}],structuredContent:signal});
        }
        if (typeof args !== 'object' || args === null || Array.isArray(args) || Object.keys(args).length) return error(-32602, 'No arguments expected');
        if (msg.params?.name === 'get_repair_v61') {
          let state; try { state=publicRepairState(loadRepairState()); } catch { return error(-32603,'Local state unavailable'); }
          return result({content:[{type:'text',text:state?JSON.stringify(state):'No hay una rectificación v6.1 iniciada.'}],structuredContent:{state}});
        }
        if(msg.params?.name==='open_project_workspace_v74'){
          if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==0)return error(-32602,'Invalid panel arguments');
          return result({content:[{type:'text',text:'Workspace Desktop abierto. No se ha autorizado ejecución.'}],structuredContent:{workspace:'v74'}});
        }
        if(msg.params?.name==='open_project_workspace_v73'){
          if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==0)return error(-32602,'Invalid panel arguments');
          return result({content:[{type:'text',text:'Workspace Desktop abierto. No se ha autorizado ejecución.'}],structuredContent:{workspace:'v73'}});
        }
        if(msg.params?.name==='open_project_conversation_panel_v72'){
          if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==0)return error(-32602,'Invalid panel arguments');
          return result({content:[{type:'text',text:'Panel experimental abierto. No se ha autorizado ejecución.'}],structuredContent:{probe:'conversation-panel-v72'}});
        }
        if(msg.params?.name==='open_project_runner_v7')return result({content:[{type:'text',text:'Abre el panel y autoriza explícitamente el plan revisado con el código local.'}],structuredContent:{probe:'project-v7'}});
        if(msg.params?.name==='open_taskflow_runner_v6102')return result({content:[{type:'text',text:'Panel abierto. La activación requiere el código local y un clic explícito del usuario.'}],structuredContent:{probe:'taskflow-v6102'}});
        if (msg.params?.name === 'ci_probe_v5') return result({content:[{type:'text',text:'Diagnóstico CI v5: requiere autorización explícita y un ID de ejecución.'}],structuredContent:{probe:'ci-v5'}});
        if (msg.params?.name === 'persistence_probe_v4') return result({content:[{type:'text',text:'Diagnóstico de persistencia v4. Requiere clic explícito para iniciar y otro para enviar el único ACK.'}],structuredContent:{probe:'persistence-v4'}});
        if (msg.params?.name === 'event_probe_v3') return result({content: [{type:'text',text:'Prueba de evento v3: espera autorización explícita en el panel.'}],structuredContent:{probe:'event-v3'}});
        if (msg.params?.name === 'render_probe') return result({content: [{type:'text',text:'Prueba visual v2; permite enviar un único ACK mediante un clic explícito.'}],structuredContent:{probe:'render-v2'}});
        return result({ content: [{ type: 'text', text: report ? JSON.stringify(report) : 'No hay eventos de prueba.' }], structuredContent: { report } });
      }
      default: return error(-32601, 'Method not found');
    }
  });
  // Local only: synthetic events and normalized evidence from the dedicated lab workflow. Never tunnel this port.
  const admin = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || !['/emit','/ci-report-v5','/planner-v67','/activity-v68','/workspace-details'].includes(req.url)) return json(res, 404, { error: 'not found' });
    if (!String(req.headers['content-type']).startsWith('application/json') || req.headers.origin) return json(res, 403, { error: 'Local CLI only' });
    try {
      if(req.url==='/workspace-details'){
        if(req.headers.host!=='127.0.0.1:'+admin.address().port)return json(res,403,{error:'Loopback required'});
        const d=await readJson(req,MAX_WORKSPACE_DETAILS_BYTES+1024);if(d?.action!=='workspace-details')return json(res,400,{error:'invalid payload'});
        return json(res,200,activityBridge.admin(d));
      }
      if(req.url==='/activity-v68'){
        if(req.headers.host!=='127.0.0.1:'+admin.address().port)return json(res,403,{error:'Loopback required'});
        return json(res,200,activityBridge.admin(await readJson(req,25000)));
      }
      if(req.url==='/planner-v67'){
        if(req.headers.host!=='127.0.0.1:'+admin.address().port)return json(res,403,{error:'Loopback required'});
        return json(res,200,{job:planningBridge.admin(await readJson(req,150000))});
      }
      const body = await readJson(req);
      if(req.url==='/ci-report-v5'){
        const normalized=normalizeReport(body);
        if(ciReports.has(normalized.runId))return json(res,409,{error:'Run already published'});
        if(ciReports.size>=100)ciReports.delete(ciReports.keys().next().value);
        ciReports.set(normalized.runId,normalized);
        log('[CI-V5] '+JSON.stringify(normalized));
        return json(res,201,{report:normalized});
      }
      if (!['PASS', 'FAIL'].includes(body.status)) return json(res, 400, { error: 'status must be PASS or FAIL' });
      report = { id: randomUUID(), taskId: 'LAB-001', source: 'synthetic', status: body.status, createdAt: new Date().toISOString(), checks: { unitTests: body.status }, error: body.status === 'FAIL' ? 'Expected 200, received 500 (synthetic)' : null };
      return json(res, 201, { report });
    } catch { return json(res, 400, { error: 'invalid payload' }); }
  });
  return { mcp, admin };
}
export function startMcp() {
  const { mcp, admin } = createLab();
  mcp.listen(Number(process.env.PORT || 8787), '127.0.0.1', () => console.log('MCP http://127.0.0.1:' + mcp.address().port + '/mcp'));
  admin.listen(Number(process.env.ADMIN_PORT || 8788), '127.0.0.1', () => console.log('Local emitter http://127.0.0.1:' + admin.address().port));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)startMcp();
