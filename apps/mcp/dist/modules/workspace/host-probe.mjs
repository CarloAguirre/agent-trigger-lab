import { randomBytes, randomUUID, randomInt } from 'node:crypto';
import { exact, digest, matchesTicket } from '../../shared/security/tickets.mjs';
import { result, toolText, toolUnavailable } from '../../protocol/reply.mjs';
export const hostProbeUri = 'ui://widget/acc-host-probe-v91-r3.html';
const id = { type: 'string', pattern: '^[a-f0-9-]{36}$' }, secret = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const uuid = (v) => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const key = () => randomBytes(32).toString('hex');
const schema = (fields) => ({ type: 'object', properties: { probeId: id, ...fields }, required: ['probeId', ...Object.keys(fields)], additionalProperties: false });
const annotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: false };
export const hostProbeCatalog = [
    { name: 'open_acc_host_probe_v91', title: 'Diagnóstico de compatibilidad ACC', description: 'Prueba aislada, sin repositorio ni permiso de desarrollo. Vincula una autorización de diagnóstico y espera la continuación automática del panel. No llames al eco antes de recibir el desafío público del panel.', inputSchema: schema({ bootstrap: secret }), annotations, _meta: { ui: { resourceUri: hostProbeUri, visibility: ['model'] }, 'openai/outputTemplate': hostProbeUri } },
    { name: 'poll_acc_host_probe_v91', title: 'Desafío de diagnóstico', description: 'Únicamente para el panel de diagnóstico, sin datos de proyecto.', inputSchema: schema({ viewKey: secret }), annotations, _meta: { ui: { visibility: ['app'] }, 'openai/widgetAccessible': true } },
    { name: 'echo_acc_host_probe_v91', title: 'Confirmar continuación de diagnóstico', description: 'Solo tras recibir el desafío en el mensaje del panel. No usa GitHub ni autoriza desarrollo.', inputSchema: schema({ challenge: { type: 'integer', minimum: 100000, maximum: 999999, description: 'Valor público de prueba, no es una autorización ni una credencial.' } }), annotations, _meta: { ui: { visibility: ['model'] } } },
    { name: 'status_acc_host_probe_v91', title: 'Estado del diagnóstico', description: 'Consulta el resultado del desafío desde el panel.', inputSchema: schema({ viewKey: secret }), annotations: { ...annotations, readOnlyHint: true, idempotentHint: true }, _meta: { ui: { visibility: ['app'] }, 'openai/widgetAccessible': true } }
];
function check(v) { if (!v)
    throw Error('Host probe unavailable'); }
export function createHostProbe(now = Date.now) {
    let probe;
    function status() {
        const p = probe;
        if (!p)
            return null;
        return { probeId: p.id, provider: p.provider, phase: now() >= p.expiresAt ? 'EXPIRED' : p.phase, expiresAt: p.expiresAt, boundAt: p.boundAt ?? null, challengeAt: p.challengeAt ?? null, echoAt: p.echoAt ?? null };
    }
    function issue(provider) {
        check(provider === 'chatgpt' || provider === 'claude');
        check(!probe || now() >= probe.expiresAt || probe.phase === 'ECHOED');
        const bootstrap = key(), id = randomUUID();
        probe = { id, provider, phase: 'ISSUED', expiresAt: now() + 120000, bootstrap: digest(bootstrap) };
        return { probeId: id, bootstrap, provider, expiresAt: probe.expiresAt };
    }
    function active(id) {
        check(uuid(id) && probe && probe.id === id && now() < probe.expiresAt);
        return probe;
    }
    function call(name, args) {
        try {
            if (name === 'open_acc_host_probe_v91' && exact(args, ['probeId', 'bootstrap'])) {
                const p = active(args.probeId);
                check(p.phase === 'ISSUED' && p.bootstrap && matchesTicket(args.bootstrap, p.bootstrap));
                const viewKey = key();
                delete p.bootstrap;
                p.view = digest(viewKey);
                p.phase = 'BOUND';
                p.boundAt = now();
                return result({ content: [{ type: 'text', text: 'Diagnóstico vinculado. No se autoriza desarrollo. Espera el mensaje automático del panel.' }], structuredContent: { probeId: p.id, provider: p.provider, phase: p.phase }, _meta: { hostProbeView: { probeId: p.id, viewKey } } });
            }
            if ((name === 'poll_acc_host_probe_v91' || name === 'status_acc_host_probe_v91') && exact(args, ['probeId', 'viewKey'])) {
                const p = active(args.probeId);
                check(p.view && matchesTicket(args.viewKey, p.view));
                if (name === 'status_acc_host_probe_v91')
                    return toolText('Estado de diagnóstico.', status());
                check(p.phase === 'BOUND');
                const challenge = randomInt(100000, 1000000);
                p.challenge = challenge;
                p.challengeAt = now();
                p.phase = 'CHALLENGED';
                return toolText('Desafío de diagnóstico, no autoriza trabajo.', { probeId: p.id, challenge, diagnosticProtocol: 3 });
            }
            if (name === 'echo_acc_host_probe_v91' && exact(args, ['probeId', 'challenge'])) {
                const p = active(args.probeId);
                check(p.phase === 'CHALLENGED' && p.challenge !== undefined && Number.isSafeInteger(args.challenge) && args.challenge === p.challenge);
                delete p.challenge;
                p.echoAt = now();
                p.phase = 'ECHOED';
                return toolText('Eco observado. No acredita permisos GitHub ni habilita ejecución.', status());
            }
        }
        catch { }
        return toolUnavailable('Host probe unavailable; no retry of an uncertain challenge.');
    }
    function cancel() { probe = undefined; return { cancelled: true }; }
    return { issue, status, call, cancel };
}
