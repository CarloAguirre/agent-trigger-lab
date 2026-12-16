import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { normalizeReport, validRunId } from '../../../../../src/ci-report.mjs';
import { load as loadRepairState, publicState as publicRepairState } from '../../../../../src/repair-v61.mjs';
import { taskId as validTaskV62, publicState as publicRepairV62 } from '../../../../../src/repair-v62.mjs';
import { record, exact } from '../../shared/security/tickets.mjs';
import { error, toolText } from '../../protocol/reply.mjs';
import { persistencePhases } from '../../resources/assets.mjs';
const panelReplies = {
    open_project_workspace_v74: { text: 'Workspace Desktop abierto. No se ha autorizado ejecución.', data: { workspace: 'v74' } },
    open_project_workspace_v73: { text: 'Workspace Desktop abierto. No se ha autorizado ejecución.', data: { workspace: 'v73' } },
    open_project_conversation_panel_v72: { text: 'Panel experimental abierto. No se ha autorizado ejecución.', data: { probe: 'conversation-panel-v72' } },
    open_project_runner_v7: { text: 'Abre el panel y autoriza explícitamente el plan revisado con el código local.', data: { probe: 'project-v7' } },
    open_taskflow_runner_v6102: { text: 'Panel abierto. La activación requiere el código local y un clic explícito del usuario.', data: { probe: 'taskflow-v6102' } },
    ci_probe_v5: { text: 'Diagnóstico CI v5: requiere autorización explícita y un ID de ejecución.', data: { probe: 'ci-v5' } },
    persistence_probe_v4: { text: 'Diagnóstico de persistencia v4. Requiere clic explícito para iniciar y otro para enviar el único ACK.', data: { probe: 'persistence-v4' } },
    event_probe_v3: { text: 'Prueba de evento v3: espera autorización explícita en el panel.', data: { probe: 'event-v3' } },
    render_probe: { text: 'Prueba visual v2; permite enviar un único ACK mediante un clic explícito.', data: { probe: 'render-v2' } }
};
export function createDiagnostics(log) {
    let report = null;
    const ciReports = new Map();
    function publishCi(body) {
        const normalized = normalizeReport(body);
        if (ciReports.has(normalized.runId))
            return { status: 409, body: { error: 'Run already published' } };
        if (ciReports.size >= 100) {
            const oldest = ciReports.keys().next().value;
            if (oldest !== undefined)
                ciReports.delete(oldest);
        }
        ciReports.set(normalized.runId, normalized);
        log('[CI-V5] ' + JSON.stringify(normalized));
        return { status: 201, body: { report: normalized } };
    }
    function emit(body) {
        const status = record(body).status;
        if (status !== 'PASS' && status !== 'FAIL')
            return { status: 400, body: { error: 'status must be PASS or FAIL' } };
        report = { id: randomUUID(), taskId: 'LAB-001', source: 'synthetic', status, createdAt: new Date().toISOString(), checks: { unitTests: status }, error: status === 'FAIL' ? 'Expected 200, received 500 (synthetic)' : null };
        return { status: 201, body: { report } };
    }
    function tool(name, args) {
        if (name === 'get_repair_v62') {
            if (!exact(args, ['taskId']) || !validTaskV62(args.taskId))
                return error(-32602, 'Invalid task ID');
            let state = null;
            try {
                const raw = readFileSync(join(homedir(), '.agent-trigger-lab', 'v62', args.taskId + '.json'));
                if (raw.length > 1048576)
                    throw Error('State too large');
                const stored = JSON.parse(raw.toString('utf8'));
                if (record(record(stored).task).id !== args.taskId)
                    throw Error('Task mismatch');
                state = publicRepairV62(stored);
            }
            catch (e) {
                if (record(e).code !== 'ENOENT')
                    return error(-32603, 'Local state unavailable');
            }
            return toolText(state ? JSON.stringify(state) : 'Tarea v6.2 no iniciada.', { state });
        }
        if (name === 'get_ci_report_v5') {
            if (!exact(args, ['runId']) || !validRunId(args.runId))
                return error(-32602, 'Invalid run ID');
            const ciReport = ciReports.get(args.runId) ?? null;
            return toolText(ciReport ? JSON.stringify(ciReport) : 'Reporte CI todavía no disponible.', { report: ciReport });
        }
        if (name === 'persistence_probe_ping') {
            if (!exact(args, ['runId', 'phase']) || typeof args.runId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(args.runId) || typeof args.phase !== 'string' || !persistencePhases.includes(args.phase))
                return error(-32602, 'Invalid diagnostic signal');
            const signal = { runId: args.runId, phase: args.phase, serverTime: new Date().toISOString() };
            log('[PERSISTENCE-V4] ' + JSON.stringify(signal));
            return toolText(JSON.stringify(signal), signal);
        }
        if (!exact(args, []))
            return error(-32602, 'No arguments expected');
        if (name === 'get_repair_v61') {
            let state;
            try {
                state = publicRepairState(loadRepairState());
            }
            catch {
                return error(-32603, 'Local state unavailable');
            }
            return toolText(state ? JSON.stringify(state) : 'No hay una rectificación v6.1 iniciada.', { state });
        }
        if (Object.hasOwn(panelReplies, name)) {
            const p = panelReplies[name];
            return toolText(p.text, p.data);
        }
        return toolText(report ? JSON.stringify(report) : 'No hay eventos de prueba.', { report });
    }
    return { publishCi, emit, tool };
}
