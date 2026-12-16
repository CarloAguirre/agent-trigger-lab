import { validPaths, claudeUsageFromResult, encodeClaudeUsage } from '@agent/contracts';
import { record } from '../../shared/security/tickets.mjs';
import { pstackSource } from '../methodology/pstack-snapshot.mjs';
import { pstackInstruction, createPstackTools } from '../methodology/pstack.mjs';
import { createClaudeStream } from './progress.mjs';
import { runCommand, userEnvironment } from './process.mjs';
export const proposalSchema = { type: 'object', properties: { contextHash: { type: 'string' }, activities: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, mode: { type: 'string', enum: ['AGENT', 'HUMAN', 'MIXED', 'EXTERNAL'] }, objective: { type: 'string' }, dependencies: { type: 'array', items: { type: 'string' } }, acceptance: { type: 'array', items: { type: 'string' } }, validation: { type: 'string' }, blockers: { type: 'array', items: { type: 'string' } }, principles: { type: 'array', items: { type: 'string' } }, paths: { type: 'array', items: { type: 'string' } } }, required: ['id', 'mode', 'objective', 'dependencies', 'acceptance', 'validation', 'blockers', 'principles', 'paths'], additionalProperties: false } } }, required: ['contextHash', 'activities'], additionalProperties: false };
export function claudeArguments(paths, planning, readOnly = false) {
    if (planning || readOnly ? paths.length !== 0 : !validPaths(paths))
        throw Error('Invalid Claude write scope');
    const tools = ['Read', 'Glob', 'Grep', ...(planning || readOnly ? [] : ['Edit', 'Write'])];
    // Only the operator's explicitly approved activity paths are pre-authorized.
    // The host retains normal permission checks. No Bash, Git, subagent or unsafe mode.
    const allow = ['Read', 'Glob', 'Grep', 'mcp__acc_pstack__get_pstack_catalog_v83', 'mcp__acc_pstack__get_pstack_document_v83', ...paths.flatMap(p => ['Edit(./' + p + ')', 'Write(./' + p + ')'])];
    const config = { mcpServers: { acc_pstack: { type: 'http', url: 'http://127.0.0.1:8787/pstack' } } };
    const settings = { permissions: { deny: ['Bash', 'PowerShell', ...(readOnly ? ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Agent', 'Task'] : []), 'Read(./.env)', 'Read(./.env.*)', 'Read(./**/.env)', 'Read(./**/.env.*)', 'Read(./**/.git/**)', 'Read(./**/secrets/**)', 'Read(./**/credentials/**)'] } };
    return ['--print', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'default', '--max-turns', '24', '--tools', tools.join(','), '--allowedTools', allow.join(','), '--strict-mcp-config', '--mcp-config', JSON.stringify(config), '--setting-sources', 'user', '--settings', JSON.stringify(settings), ...(planning ? ['--json-schema', JSON.stringify(proposalSchema)] : [])];
}
export function parseClaudeOutput(stdout, planning) {
    const data = record(JSON.parse(stdout));
    if (data.type !== 'result' || data.subtype !== 'success' || data.is_error !== false || Array.isArray(data.permission_denials) && data.permission_denials.length > 0)
        throw Error('Claude execution not confirmed or permissions denied');
    if (planning) {
        if (data.structured_output !== undefined)
            return data.structured_output;
        if (typeof data.result !== 'string')
            throw Error('Claude returned no structured plan');
        return JSON.parse(data.result);
    }
    if (typeof data.result !== 'string')
        throw Error('Claude returned no result');
    return data.result;
}
export const claudeHostPolicy = 'En Claude Code, ACC es el ejecutor autorizado de Git, instalación, build, test, evidencia local y publicación. Tú planificas o editas archivos del alcance; ACC ejecuta los comandos de validación tras tus cambios y antes de avanzar. No solicites permiso rutinario para Bash ni acceso a GitHub Actions: no necesitas ejecutarlos tú. Una comprobación aún no ejecutada se describe en validation/acceptance, no en blockers. Registra blockers solo para impedimentos concretos verificados que ACC y el agente no pueden resolver dentro del alcance; no inventes ni suprimas impedimentos reales. El plan no declara pruebas realizadas. Usa los documentos Pstack completos incluidos a continuación; consulta el catálogo MCP para referencias adicionales.';
export function createClaudeCli(file, command = runCommand) {
    const methodology = createPstackTools();
    return async function run({ cwd, paths, planning = false, readOnly = false, phase, prompt, signal, deadline, emit = () => { } }) {
        const time = Math.min(240000, deadline - Date.now());
        if (time <= 0 || signal.aborted)
            throw Error('Claude authorization expired');
        const stream = createClaudeStream(emit, paths);
        let streamed = false;
        emit('[Pstack] Versión fijada: ' + pstackSource.commit);
        const core = await methodology.coreContext(path => emit('[Pstack] Documento verificado e incluido en contexto: ' + path));
        emit('[Pstack] Contexto metodológico verificado; iniciando Claude Code');
        let final, outcome = 'failed';
        try {
            const r = await command(file, claudeArguments(paths, planning, readOnly), { cwd, env: userEnvironment(), signal, timeout: time, input: pstackInstruction + '\n\n' + claudeHostPolicy + '\n\n' + core + '\n\n' + claudeHostPolicy + '\n\n' + prompt, maxBytes: 8 * 1024 * 1024, onStdout: chunk => { streamed = true; stream.write(chunk); } });
            if (!streamed)
                stream.write(Buffer.from(r.stdout));
            // A terminal error result can still carry billable usage.
            if (r.code !== 0) {
                try {
                    final = stream.finish();
                }
                catch { /* metrics unavailable */ }
                throw Error('Claude Code returned a nonzero exit code; check authentication and permissions');
            }
            final = stream.finish();
            const result = parseClaudeOutput(JSON.stringify(final), planning);
            outcome = 'ok';
            emit('[Claude] Respuesta final recibida y validada por ACC');
            return result;
        }
        finally {
            // Exactly one sample per CLI invocation, including failures. Missing usage is not zero.
            try {
                emit(encodeClaudeUsage(claudeUsageFromResult(final, planning ? 'plan' : phase ?? 'implementation', outcome)));
            }
            catch { /* observability must never alter execution */ }
        }
    };
}
