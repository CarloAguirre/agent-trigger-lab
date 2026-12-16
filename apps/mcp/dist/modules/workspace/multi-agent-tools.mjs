import { validMultiBinding, validMultiAuthorizedActivity } from '@agent/contracts';
import { createMultiSessionRegistry, MultiSessionError } from './multi-session-registry.mjs';
import { exact, hex, digest, matchesTicket } from '../../shared/security/tickets.mjs';
import { result, toolText, toolUnavailable, error } from '../../protocol/reply.mjs';
import { createHostProbe, hostProbeCatalog } from './host-probe.mjs';
export const multiAgentUri = 'ui://widget/acc-multi-agent-v90-r4.html';
const idSchema = { type: 'string', pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' };
const secretSchema = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const uuid = (v) => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const schema = (key) => ({ type: 'object', properties: { sessionId: idSchema, [key]: secretSchema }, required: ['sessionId', key], additionalProperties: false });
const stateful = { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: false };
export const multiAgentCatalog = [
    { name: 'bind_multi_agent_v90', title: 'Vincular agente ACC v9', description: 'Consume una autorización individual emitida por el supervisor local. No inicia trabajo ni devuelve la actividad. El panel privado entregará únicamente el alcance autorizado tras la reclamación persistente. No requiere conservar credenciales en el modelo.', inputSchema: schema('bootstrap'), annotations: stateful, _meta: { ui: { visibility: ['model'], resourceUri: multiAgentUri }, 'openai/outputTemplate': multiAgentUri } },
    { name: 'dispatch_multi_agent_activity_v90', title: 'Entregar actividad al panel autorizado', description: 'Solo para el panel privado. Reclama una única reserva anunciada y confirmada por ACC; devuelve contexto sin credenciales. No concede acceso a GitHub.', inputSchema: { type: 'object', properties: { sessionId: idSchema, dispatchKey: secretSchema, leaseId: idSchema }, required: ['sessionId', 'dispatchKey', 'leaseId'], additionalProperties: false }, annotations: stateful, _meta: { ui: { visibility: ['app'] }, 'openai/widgetAccessible': true } },
    { name: 'get_multi_agent_status_v90', title: 'Estado individual del agente ACC', description: 'Consulta el estado de la sesión vinculada, sin entregar contexto de código. Herramienta del panel.', inputSchema: schema('viewKey'), annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: { ui: { visibility: ['app'] }, 'openai/widgetAccessible': true } },
    { name: 'stop_multi_agent_v90', title: 'Revocar despacho multiagente', description: 'Detiene nuevas entregas en todas las sesiones del run. ACC reconciliará las operaciones ya autorizadas; no revierte commits.', inputSchema: schema('viewKey'), annotations: stateful, _meta: { ui: { visibility: ['app'] }, 'openai/widgetAccessible': true } }
];
/** Opt-in server composition. A trusted local supervisor alone can issue,
 * attach, complete and revoke grants. Public tools never accept those actions.
 */
export function createMultiAgentTools(options) {
    if (!hex(options.bridgeKey))
        throw Error('Invalid multi-agent bridge configuration');
    const key = digest(options.bridgeKey);
    const probe = createHostProbe(options.now);
    const registry = createMultiSessionRegistry({ now: options.now, maxConcurrent: options.maxConcurrent, heartbeatMs: options.heartbeatMs });
    function authenticated(authorization) { return typeof authorization === 'string' && authorization.startsWith('Bearer ') && matchesTicket(authorization.slice(7), key); }
    async function call(name, args) {
        if (hostProbeCatalog.some(t => t.name === name))
            return probe.call(name, args);
        try {
            if (name === 'bind_multi_agent_v90' && exact(args, ['sessionId', 'bootstrap']) && uuid(args.sessionId) && hex(args.bootstrap)) {
                const { sessionId, dispatchKey, viewKey, binding } = registry.bind(args.sessionId, args.bootstrap);
                return result({ content: [{ type: 'text', text: 'Agente vinculado. No se ha entregado actividad.' }], structuredContent: { sessionId, agentId: binding.agentId, provider: binding.provider, phase: 'BOUND' }, _meta: { multiAgentView: { sessionId, viewKey, dispatchKey } } });
            }
            if (name === 'dispatch_multi_agent_activity_v90' && exact(args, ['sessionId', 'dispatchKey', 'leaseId']) && uuid(args.sessionId) && hex(args.dispatchKey) && uuid(args.leaseId)) {
                if (args.leaseId === args.sessionId)
                    return toolText('Comprobación del canal privado; sin autorización de trabajo.', registry.probeDispatch(args.sessionId, args.dispatchKey));
                const activity = await registry.claim(args.sessionId, args.dispatchKey, args.leaseId, options.commitClaim);
                return toolText('Reserva confirmada. Entrega privada de contexto al panel.', { deliveryProtocol: 1, sessionId: args.sessionId, phase: 'CLAIMED', activity });
            }
            if (name === 'get_multi_agent_status_v90' && exact(args, ['sessionId', 'viewKey']) && uuid(args.sessionId) && hex(args.viewKey)) {
                return toolText('Estado de sesión individual.', registry.heartbeat(args.sessionId, args.viewKey));
            }
            if (name === 'stop_multi_agent_v90' && exact(args, ['sessionId', 'viewKey']) && uuid(args.sessionId) && hex(args.viewKey))
                return toolText('Despacho revocado. Consulta ACC para confirmar la detención persistente.', registry.stopFromPanel(args.sessionId, args.viewKey));
            if (!multiAgentCatalog.some(t => t.name === name))
                return error(-32602, 'Unknown tool');
            return toolUnavailable('Multi-agent session unavailable');
        }
        catch (e) {
            // Only static operation names and registry-defined codes; never arguments,
            // credentials, host metadata, context or raw exceptions.
            const operation = multiAgentCatalog.some(t => t.name === name) ? name : 'unknown';
            console.warn('[ACC v9 MCP] ' + operation + ' ' + (e instanceof MultiSessionError ? e.code : 'UNEXPECTED_FAILURE'));
            return toolUnavailable('Multi-agent session unavailable; do not retry an uncertain claim.');
        }
    }
    function admin(value) {
        try {
            if (exact(value, ['action', 'provider']) && value.action === 'probe-issue' && (value.provider === 'chatgpt' || value.provider === 'claude')) {
                if (registry.status().some(s => s.phase !== 'REVOKED'))
                    throw Error('Execution active');
                return probe.issue(value.provider);
            }
            if (exact(value, ['action']) && value.action === 'probe-status')
                return { probe: probe.status() };
            if (exact(value, ['action']) && value.action === 'probe-cancel')
                return probe.cancel();
            if (exact(value, ['action', 'binding', 'expiresAt']) && value.action === 'issue' && validMultiBinding(value.binding) && typeof value.expiresAt === 'number') {
                probe.cancel();
                return registry.issue(value.binding, value.expiresAt);
            }
            if (exact(value, ['action', 'sessionId', 'context']) && value.action === 'attach' && uuid(value.sessionId) && validMultiAuthorizedActivity(value.context)) {
                registry.attach(value.sessionId, value.context);
                return { attached: true };
            }
            if (exact(value, ['action', 'sessionId', 'leaseId']) && value.action === 'complete' && uuid(value.sessionId) && uuid(value.leaseId)) {
                registry.complete(value.sessionId, value.leaseId);
                return { completed: true };
            }
            if (exact(value, ['action']) && value.action === 'status')
                return { sessions: registry.status() };
            if (exact(value, ['action', 'executionId']) && value.action === 'reset' && uuid(value.executionId))
                return registry.reset(value.executionId);
            if (exact(value, ['action']) && value.action === 'stop') {
                registry.stop();
                return { stopped: true };
            }
            throw Error('Invalid multi-agent operation');
        }
        catch (e) {
            console.warn('[ACC v9 MCP] supervisor ' + (e instanceof MultiSessionError ? e.code : 'INVALID_OPERATION'));
            throw e;
        }
    }
    return { catalog: [...multiAgentCatalog, ...hostProbeCatalog], call, admin, authenticated };
}
