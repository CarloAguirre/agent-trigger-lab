import http from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const uri = 'ui://widget/trigger-lab.html';
const widget = readFileSync(new URL('./widget.html', import.meta.url), 'utf8');
const probeUri = 'ui://widget/render-probe-v2.html';
const probeHtml = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><h2>Agent Trigger Lab - prueba visual v2</h2><p id="status" role="status">HTML cargado; esperando inicialización MCP Apps.</p><button id="send" type="button" disabled>Enviar mensaje de prueba (ACK)</button><script>
const status = document.getElementById('status');
const button = document.getElementById('send');
let initialized = false;
let sent = false;
window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.data?.jsonrpc !== '2.0') return;
  const msg = event.data;
  if (msg.id === 1 && !initialized) {
    if (msg.error) { status.textContent = 'Inicialización rechazada.'; return; }
    if (!msg.result) return;
    window.parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/initialized',params:{}},'*');
    initialized = true;
    status.textContent = 'MCP Apps: conexión inicializada.';
    button.disabled = false;
  } else if (msg.id === 2 && sent) {
    status.textContent = msg.error || msg.result?.isError ? 'El host rechazó el mensaje. No se reintentará.' : 'El host respondió; verifica si aparece ACK-MCP-V2 en el chat.';
  }
});
button.addEventListener('click', (event) => {
  if (!event.isTrusted || !initialized || sent) return;
  sent = true;
  button.disabled = true;
  status.textContent = 'Mensaje solicitado; esperando respuesta del host.';
  window.parent.postMessage({jsonrpc:'2.0',id:2,method:'ui/message',params:{role:'user',content:[{type:'text',text:'Prueba manual autorizada de Agent Trigger Lab. Responde solamente ACK-MCP-V2. No ejecutes herramientas.'}]}},'*');
});
window.parent.postMessage({jsonrpc:'2.0',id:1,method:'ui/initialize',params:{appInfo:{name:'render-probe',version:'2.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'}},'*');
</script></body></html>`;
const eventProbeUri = 'ui://widget/event-probe-v3.html';
const eventProbeHtml = readFileSync(new URL('./event-probe.html', import.meta.url), 'utf8');
const persistenceUri = 'ui://widget/persistence-probe-v4.html';
const persistenceHtml = readFileSync(new URL('./persistence-probe.html', import.meta.url), 'utf8');
const persistencePhases = ['before_send','after_5s','after_15s','after_30s'];
const mimeType = 'text/html;profile=mcp-app';
const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true };
const tools = [
  { name: 'persistence_probe_v4', title: 'Diagnóstico de persistencia v4', description: 'Abre una prueba manual de persistencia visual con un único ACK autorizado y hasta tres consultas de diagnóstico posteriores. No encadena mensajes.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { ui: { resourceUri: persistenceUri }, 'openai/outputTemplate': persistenceUri } },
  { name: 'persistence_probe_ping', title: 'Consultar reloj de diagnóstico', description: 'Devuelve la hora del servidor y registra en el log técnico una señal sintética identificada por runId y phase. No modifica datos de negocio.', inputSchema: { type: 'object', properties: { runId: {type:'string',pattern:'^[0-9a-f-]{36}
  { name: 'event_probe_v3', title: 'Prueba de evento único v3', description: 'Abre una prueba de 60 segundos que requiere autorización explícita en el panel. Solo observa eventos FAIL sintéticos y solicita un ACK como máximo. No ejecuta cambios.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { ui: { resourceUri: eventProbeUri }, 'openai/outputTemplate': eventProbeUri } },
  { name: 'render_probe', title: 'Prueba visual mínima', description: 'Muestra un componente de diagnóstico con un botón para solicitar un único mensaje de prueba mediante un clic explícito. No envía mensajes al abrirse.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { ui: { resourceUri: probeUri }, 'openai/outputTemplate': probeUri } },
  { name: 'open_trigger_lab', title: 'Abrir laboratorio de eventos', description: 'Muestra el panel para una prueba manual o una prueba de un solo evento sintético, expresamente armada por el usuario.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { ui: { resourceUri: uri }, 'openai/outputTemplate': uri, 'openai/widgetAccessible': true } },
  { name: 'get_latest_report', title: 'Consultar evento de prueba', description: 'Devuelve el último evento sintético de CI. No contiene información de clientes.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { 'openai/widgetAccessible': true } }
];
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
async function readJson(req) {
  let body = ''; for await (const chunk of req) { body += chunk; if (Buffer.byteLength(body) > 4096) throw new Error('body too large'); }
  return JSON.parse(body || '{}');
}
export function createLab({log = console.log} = {}) {
  let report = null;
  const mcp = http.createServer(async (req, res) => {
    if (req.url === '/health' && req.method === 'GET') return json(res, 200, { ok: true });
    if (req.url !== '/mcp') return json(res, 404, { error: 'not found' });
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(res, 405, { error: 'POST only; no SSE stream' }); }
    let msg; try { msg = await readJson(req); } catch { return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } });
    if (msg.id === undefined) { res.writeHead(202); return res.end(); }
    const result = value => json(res, 200, { jsonrpc: '2.0', id: msg.id, result: value });
    const error = (code, message) => json(res, 200, { jsonrpc: '2.0', id: msg.id, error: { code, message } });
    switch (msg.method) {
      case 'initialize': return result({ protocolVersion: versions.includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : versions[0], serverInfo: { name: 'agent-trigger-lab', version: '0.1.0' }, capabilities: { tools: {}, resources: {} } });
      case 'ping': return result({});
      case 'tools/list': return result({ tools });
      case 'resources/list': return result({ resources: [{ uri, name: 'Trigger lab', mimeType }, { uri: probeUri, name: 'Render probe', mimeType }, { uri: eventProbeUri, name: 'Event probe v3', mimeType }, { uri: persistenceUri, name: 'Persistence probe v4', mimeType }] });
      case 'resources/templates/list': return result({ resourceTemplates: [] });
      case 'resources/read': if (msg.params?.uri === persistenceUri) return result({ contents: [{ uri: persistenceUri, mimeType, text: persistenceHtml }] }); if (msg.params?.uri === eventProbeUri) return result({ contents: [{ uri: eventProbeUri, mimeType, text: eventProbeHtml }] }); if (msg.params?.uri === probeUri) return result({ contents: [{ uri: probeUri, mimeType, text: probeHtml }] }); return msg.params?.uri === uri ? result({ contents: [{ uri, mimeType, text: widget, _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } }, 'openai/widgetDescription': 'Panel de prueba de eventos sintéticos de CI' } }] }) : error(-32602, 'Unknown resource');
      case 'tools/call': {
        if (!tools.some(t => t.name === msg.params?.name)) return error(-32602, 'Unknown tool');
        const args = msg.params?.arguments ?? {};
        if (msg.params?.name === 'persistence_probe_ping') {
          if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length !== 2 || typeof args.runId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(args.runId) || !persistencePhases.includes(args.phase)) return error(-32602, 'Invalid diagnostic signal');
          const signal = {runId:args.runId,phase:args.phase,serverTime:new Date().toISOString()};
          log('[PERSISTENCE-V4] '+JSON.stringify(signal));
          return result({content:[{type:'text',text:JSON.stringify(signal)}],structuredContent:signal});
        }
        if (typeof args !== 'object' || args === null || Array.isArray(args) || Object.keys(args).length) return error(-32602, 'No arguments expected');
        if (msg.params?.name === 'persistence_probe_v4') return result({content:[{type:'text',text:'Diagnóstico de persistencia v4. Requiere clic explícito para iniciar y otro para enviar el único ACK.'}],structuredContent:{probe:'persistence-v4'}});
        if (msg.params?.name === 'event_probe_v3') return result({content: [{type:'text',text:'Prueba de evento v3: espera autorización explícita en el panel.'}],structuredContent:{probe:'event-v3'}});
        if (msg.params?.name === 'render_probe') return result({content: [{type:'text',text:'Prueba visual v2; permite enviar un único ACK mediante un clic explícito.'}],structuredContent:{probe:'render-v2'}});
        return result({ content: [{ type: 'text', text: report ? JSON.stringify(report) : 'No hay eventos de prueba.' }], structuredContent: { report } });
      }
      default: return error(-32601, 'Method not found');
    }
  });
  // This port is local only and must never be tunneled. No real CI payloads accepted.
  const admin = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/emit') return json(res, 404, { error: 'not found' });
    if (!String(req.headers['content-type']).startsWith('application/json') || req.headers.origin) return json(res, 403, { error: 'Local CLI only' });
    try {
      const body = await readJson(req);
      if (!['PASS', 'FAIL'].includes(body.status)) return json(res, 400, { error: 'status must be PASS or FAIL' });
      report = { id: randomUUID(), taskId: 'LAB-001', source: 'synthetic', status: body.status, createdAt: new Date().toISOString(), checks: { unitTests: body.status }, error: body.status === 'FAIL' ? 'Expected 200, received 500 (synthetic)' : null };
      return json(res, 201, { report });
    } catch { return json(res, 400, { error: 'invalid payload' }); }
  });
  return { mcp, admin };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { mcp, admin } = createLab();
  mcp.listen(Number(process.env.PORT || 8787), '127.0.0.1', () => console.log('MCP http://127.0.0.1:' + mcp.address().port + '/mcp'));
  admin.listen(Number(process.env.ADMIN_PORT || 8788), '127.0.0.1', () => console.log('Local emitter http://127.0.0.1:' + admin.address().port));
}
}, phase: {type:'string',enum:persistencePhases} }, required:['runId','phase'], additionalProperties:false }, annotations, _meta: { 'openai/widgetAccessible': true } },
  { name: 'event_probe_v3', title: 'Prueba de evento único v3', description: 'Abre una prueba de 60 segundos que requiere autorización explícita en el panel. Solo observa eventos FAIL sintéticos y solicita un ACK como máximo. No ejecuta cambios.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { ui: { resourceUri: eventProbeUri }, 'openai/outputTemplate': eventProbeUri } },
  { name: 'render_probe', title: 'Prueba visual mínima', description: 'Muestra un componente de diagnóstico con un botón para solicitar un único mensaje de prueba mediante un clic explícito. No envía mensajes al abrirse.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { ui: { resourceUri: probeUri }, 'openai/outputTemplate': probeUri } },
  { name: 'open_trigger_lab', title: 'Abrir laboratorio de eventos', description: 'Muestra el panel para una prueba manual o una prueba de un solo evento sintético, expresamente armada por el usuario.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { ui: { resourceUri: uri }, 'openai/outputTemplate': uri, 'openai/widgetAccessible': true } },
  { name: 'get_latest_report', title: 'Consultar evento de prueba', description: 'Devuelve el último evento sintético de CI. No contiene información de clientes.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations, _meta: { 'openai/widgetAccessible': true } }
];
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
async function readJson(req) {
  let body = ''; for await (const chunk of req) { body += chunk; if (Buffer.byteLength(body) > 4096) throw new Error('body too large'); }
  return JSON.parse(body || '{}');
}
export function createLab() {
  let report = null;
  const mcp = http.createServer(async (req, res) => {
    if (req.url === '/health' && req.method === 'GET') return json(res, 200, { ok: true });
    if (req.url !== '/mcp') return json(res, 404, { error: 'not found' });
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(res, 405, { error: 'POST only; no SSE stream' }); }
    let msg; try { msg = await readJson(req); } catch { return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } });
    if (msg.id === undefined) { res.writeHead(202); return res.end(); }
    const result = value => json(res, 200, { jsonrpc: '2.0', id: msg.id, result: value });
    const error = (code, message) => json(res, 200, { jsonrpc: '2.0', id: msg.id, error: { code, message } });
    switch (msg.method) {
      case 'initialize': return result({ protocolVersion: versions.includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : versions[0], serverInfo: { name: 'agent-trigger-lab', version: '0.1.0' }, capabilities: { tools: {}, resources: {} } });
      case 'ping': return result({});
      case 'tools/list': return result({ tools });
      case 'resources/list': return result({ resources: [{ uri, name: 'Trigger lab', mimeType }, { uri: probeUri, name: 'Render probe', mimeType }, { uri: eventProbeUri, name: 'Event probe v3', mimeType }] });
      case 'resources/templates/list': return result({ resourceTemplates: [] });
      case 'resources/read': if (msg.params?.uri === eventProbeUri) return result({ contents: [{ uri: eventProbeUri, mimeType, text: eventProbeHtml }] }); if (msg.params?.uri === probeUri) return result({ contents: [{ uri: probeUri, mimeType, text: probeHtml }] }); return msg.params?.uri === uri ? result({ contents: [{ uri, mimeType, text: widget, _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } }, 'openai/widgetDescription': 'Panel de prueba de eventos sintéticos de CI' } }] }) : error(-32602, 'Unknown resource');
      case 'tools/call': {
        if (!tools.some(t => t.name === msg.params?.name)) return error(-32602, 'Unknown tool');
        const args = msg.params?.arguments ?? {};
        if (typeof args !== 'object' || args === null || Array.isArray(args) || Object.keys(args).length) return error(-32602, 'No arguments expected');
        if (msg.params?.name === 'event_probe_v3') return result({content: [{type:'text',text:'Prueba de evento v3: espera autorización explícita en el panel.'}],structuredContent:{probe:'event-v3'}});
        if (msg.params?.name === 'render_probe') return result({content: [{type:'text',text:'Prueba visual v2; permite enviar un único ACK mediante un clic explícito.'}],structuredContent:{probe:'render-v2'}});
        return result({ content: [{ type: 'text', text: report ? JSON.stringify(report) : 'No hay eventos de prueba.' }], structuredContent: { report } });
      }
      default: return error(-32601, 'Method not found');
    }
  });
  // This port is local only and must never be tunneled. No real CI payloads accepted.
  const admin = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/emit') return json(res, 404, { error: 'not found' });
    if (!String(req.headers['content-type']).startsWith('application/json') || req.headers.origin) return json(res, 403, { error: 'Local CLI only' });
    try {
      const body = await readJson(req);
      if (!['PASS', 'FAIL'].includes(body.status)) return json(res, 400, { error: 'status must be PASS or FAIL' });
      report = { id: randomUUID(), taskId: 'LAB-001', source: 'synthetic', status: body.status, createdAt: new Date().toISOString(), checks: { unitTests: body.status }, error: body.status === 'FAIL' ? 'Expected 200, received 500 (synthetic)' : null };
      return json(res, 201, { report });
    } catch { return json(res, 400, { error: 'invalid payload' }); }
  });
  return { mcp, admin };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { mcp, admin } = createLab();
  mcp.listen(Number(process.env.PORT || 8787), '127.0.0.1', () => console.log('MCP http://127.0.0.1:' + mcp.address().port + '/mcp'));
  admin.listen(Number(process.env.ADMIN_PORT || 8788), '127.0.0.1', () => console.log('Local emitter http://127.0.0.1:' + admin.address().port));
}
