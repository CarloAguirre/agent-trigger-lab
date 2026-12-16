import * as a from './assets.mjs';
const mimeType = a.mimeType;
const csp = { ui: { csp: { connectDomains: [], resourceDomains: [] } } };
const entries = [
    { uri: a.detailWorkspaceUri, name: 'Agent Control Workspace v7.4', text: a.detailWorkspaceHtml, _meta: { ...csp, 'openai/widgetDescription': 'Workspace Desktop con detalle de actividades del plan autorizado.' } },
    { uri: a.workspaceUri, name: 'Agent Control Workspace', text: a.workspaceHtml, _meta: { ...csp, 'openai/widgetDescription': 'Workspace Desktop con estado y roadmap del proyecto autorizado.' } },
    { uri: a.conversationPanelUri, name: 'Agent Control Center conversation panel', text: a.conversationPanelHtml, _meta: { ...csp, 'openai/widgetDescription': 'Panel de conversación experimental; requiere autorización explícita y código para ejecutar.' } },
    { uri: a.projectRunnerUri, name: 'Project execution control', text: a.projectRunnerHtml, _meta: csp },
    { uri: a.runnerUri, name: 'TaskFlow execution control', text: a.runnerHtml, _meta: csp },
    { uri: a.uri, name: 'Trigger lab', text: a.widget, _meta: { ...csp, 'openai/widgetDescription': 'Panel de prueba de eventos sintéticos de CI' } },
    { uri: a.probeUri, name: 'Render probe', text: a.probeHtml },
    { uri: a.eventProbeUri, name: 'Event probe v3', text: a.eventProbeHtml },
    { uri: a.persistenceUri, name: 'Persistence probe v4', text: a.persistenceHtml },
    { uri: a.ciUri, name: 'CI probe v5', text: a.ciHtml }
];
export function listResources() { return entries.map(({ uri, name }) => ({ uri, name, mimeType })); }
export function readResource(uri) {
    const item = entries.find(e => e.uri === uri);
    if (!item)
        return null;
    return { contents: [{ uri: item.uri, mimeType, text: item.text, ...(item._meta ? { _meta: item._meta } : {}) }] };
}
