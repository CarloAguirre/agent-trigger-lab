import { readFileSync } from 'node:fs';
import { workspaceReactBundle } from './react-bundle.mjs';
const uri = 'ui://widget/trigger-lab.html';
const widget = readFileSync(new URL('../../../../src/widget.html', import.meta.url), 'utf8');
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
const eventProbeHtml = readFileSync(new URL('../../../../src/event-probe.html', import.meta.url), 'utf8');
const persistenceUri = 'ui://widget/persistence-probe-v4.html';
const persistenceHtml = readFileSync(new URL('../../../../src/persistence-probe.html', import.meta.url), 'utf8');
const persistencePhases = ['before_send', 'after_5s', 'after_15s', 'after_30s'];
const ciUri = 'ui://widget/ci-probe-v5.html';
const ciHtml = readFileSync(new URL('../../../../src/ci-probe.html', import.meta.url), 'utf8');
const projectRunnerUri = 'ui://widget/project-runner-v7.html';
const projectRunnerHtml = readFileSync(new URL('../../src/project-runner.html', import.meta.url), 'utf8');
const conversationPanelUri = 'ui://widget/project-conversation-panel-v72.html';
const conversationPanelHtml = projectRunnerHtml.replace('Agent Control Center · Sesión v7', 'Agent Control Center · Conversation Panel').replace('</h2>', '</h2><p><strong>Panel experimental v7.2.</strong> Abrir este panel no inicia desarrollo. Puedes comprobar la comunicación con la conversación sin preparar un proyecto.</p><button id="panel-probe" disabled>Probar conversación (ACK)</button><p id="panel-probe-status" role="status">Prueba opcional, sin acceso a repositorios.</p>');
const runnerUri = 'ui://widget/taskflow-runner-v6102.html';
const runnerHtml = readFileSync(new URL('../../src/taskflow-runner.html', import.meta.url), 'utf8');
const workspaceUri = 'ui://widget/agent-control-workspace-v73.html';
const workspaceTemplate = readFileSync(new URL('../../src/workspace-panel.html', import.meta.url), 'utf8');
const runnerMatch = projectRunnerHtml.match(/<script>([\s\S]*?)<\/script>/);
if (!runnerMatch)
    throw Error('Project runner script missing');
const runnerScript = runnerMatch[1];
const workspaceHtml = workspaceTemplate.replace('/* RUNNER_SCRIPT */', () => runnerScript);
const detailWorkspaceUri = 'ui://widget/agent-control-workspace-v74.html';
const detailWorkspaceCss = ` .task-button{width:100%;text-align:left;background:var(--surface);color:var(--ink);border:0;border-bottom:1px solid var(--border);font:inherit}.task-button:hover{background:var(--raised)}.task-title,.task-meta{display:block}.react-modal{width:min(680px,calc(100% - 28px));max-height:calc(100% - 28px);overflow:auto;padding:22px;border:1px solid var(--border);border-radius:12px;background:var(--surface);color:var(--ink);box-shadow:0 14px 60px #0003}.react-modal::backdrop{background:#0007}.modal-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:20px}.modal-head h2{margin-top:5px;font-size:18px}.quiet{background:transparent;color:var(--muted);border:0;font:inherit;cursor:pointer;padding:4px 8px}.modal-actions{display:flex;justify-content:flex-end;margin-top:20px}.kv{display:grid;grid-template-columns:115px minmax(0,1fr);gap:11px;font-size:12px;align-items:start}.kv dt{color:var(--muted)}.kv dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}.callout{padding:12px 14px;border:1px solid var(--border);border-radius:8px;color:var(--muted);font-size:12px;margin:12px 0}.callout strong{color:var(--ink)}.callout p{margin-top:6px;white-space:pre-wrap;overflow-wrap:anywhere}.callout ul{padding-left:20px;overflow-wrap:anywhere}.activity-detail-status{display:flex;align-items:center;gap:12px;margin-bottom:15px}.activity-detail-tabs{display:flex;gap:8px;flex-wrap:wrap;border-bottom:1px solid var(--border);padding-bottom:12px;margin-bottom:16px}.activity-detail-tabs button{flex:1}@media(max-width:420px){.kv{grid-template-columns:88px minmax(0,1fr)}.react-modal{padding:16px}} `;
const detailWorkspaceHtml = workspaceTemplate.replace('v7.3 · MCP', 'v7.4 · MCP').replace('</style>', () => detailWorkspaceCss + '</style>').replace('<script>/* RUNNER_SCRIPT */</script>', () => '<script>' + workspaceReactBundle() + '</script><script>' + runnerScript + '</script>');
const mimeType = 'text/html;profile=mcp-app';
export { uri, widget, probeUri, probeHtml, eventProbeUri, eventProbeHtml, persistenceUri, persistenceHtml, persistencePhases, ciUri, ciHtml, projectRunnerUri, projectRunnerHtml, conversationPanelUri, conversationPanelHtml, runnerUri, runnerHtml, workspaceUri, workspaceHtml, detailWorkspaceUri, detailWorkspaceHtml, mimeType };
