import { StringDecoder } from 'node:string_decoder';
import { pstackDocuments } from '../methodology/pstack-snapshot.mjs';
import { record } from '../../shared/security/tickets.mjs';
export function createClaudeProgress(now = Date.now) {
    let launch, seq = 0, entries = [];
    return {
        begin(id) { launch = id; entries = []; return (message, activityId) => { if (launch !== id || typeof message !== 'string' || !message || message.length > 400 || /[\x00-\x1f\x7f]/.test(message))
            return; entries.push({ seq: ++seq, at: now(), message, activityId: activityId ?? null }); if (entries.length > 300)
            entries.shift(); }; },
        read(id, after) { if (launch !== id)
            return { events: [], cursor: after }; const events = entries.filter(e => e.seq > after).slice(0, 100).map(e => ({ ...e })); return { events, cursor: events.at(-1)?.seq ?? after }; }
    };
}
// Public assistant text only. Withhold obvious credentials, code dumps and
// structured payloads; filtering is best-effort, not a confidentiality boundary.
// Keep each event compatible with the existing 400-character journal/connector.
export function assistantLogMessages(text) {
    const withheld = '[Claude] Mensaje omitido por posible contenido sensible o estructurado';
    if (text.length > 32000)
        return [withheld];
    const normalized = text.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!normalized)
        return [];
    if (/```|-----BEGIN [^-]+-----|(?:^|\s)[{\[]\s*["{\[]|(?:authorization|bearer)\s+[\w.+/=-]{8,}|(?:password|passwd|contrase(?:ñ|n)a|token|secret|api[_ -]?key|clave|credential|credencial|database_url|connection[_ -]?string)\s*[:=]\s*\S|(?:gh[pousr]_|github_pat_|sk-(?:ant-)?|xox[baprs]-|AKIA|ASIA)[A-Za-z0-9_-]{8,}|\b[a-f0-9]{64,}\b|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|[a-z][a-z0-9+.-]*:\/\/[^/\s@]+:[^/\s@]+@/i.test(normalized))
        return [withheld];
    const events = [];
    let rest = normalized;
    while (rest && events.length < 6) {
        let end = Math.min(rest.length, 350);
        if (end < rest.length) {
            const space = rest.lastIndexOf(' ', end);
            if (space > 175)
                end = space;
            else if (/[\uD800-\uDBFF]/.test(rest[end - 1]))
                end--;
        }
        events.push('[Claude] ' + rest.slice(0, end).trim());
        rest = rest.slice(end).trimStart();
    }
    if (rest)
        events.push('[Claude] Mensaje abreviado por límite de registro');
    return events;
}
// Show observed tool calls, public assistant messages and outcomes, not model
// prompts, private thinking, arbitrary tool arguments/results or raw stderr.
const names = { Read: 'Leer archivo', Glob: 'Buscar archivos', Grep: 'Buscar código', Edit: 'Editar archivo', Write: 'Escribir archivo', mcp__acc_pstack__get_pstack_catalog_v83: 'Consultar catálogo Pstack', mcp__acc_pstack__get_pstack_document_v83: 'Consultar documento Pstack' };
export function createClaudeStream(emit, paths = []) {
    const decoder = new StringDecoder('utf8');
    let pending = '', finished = false, result, invalid = false;
    const tools = new Map();
    const safeEmit = (m) => { try {
        emit(m);
    }
    catch { /* telemetry never authorizes or interrupts execution */ } };
    function line(raw) {
        if (!raw.trim())
            return;
        let data;
        try {
            data = record(JSON.parse(raw));
        }
        catch {
            invalid = true;
            return;
        }
        if (result) {
            invalid = true;
            return;
        }
        if (data.type === 'result') {
            result = data;
            return;
        }
        if (data.type === 'system' && data.subtype === 'init') {
            safeEmit('[Claude] Sesión iniciada');
            return;
        }
        if (data.type !== 'assistant' && data.type !== 'user')
            return;
        const content = record(data.message).content;
        if (!Array.isArray(content))
            return;
        for (const rawBlock of content) {
            const b = record(rawBlock);
            if (data.type === 'assistant' && b.type === 'tool_use' && typeof b.name === 'string' && Object.hasOwn(names, b.name)) {
                const arg = record(b.input), doc = b.name === 'mcp__acc_pstack__get_pstack_document_v83' && typeof arg.path === 'string' ? pstackDocuments.find(d => d.path === arg.path) : undefined;
                const label = names[b.name] + (doc ? ' · ' + doc.path : '');
                const path = typeof arg.file_path === 'string' ? arg.file_path.replace(/\\/g, '/') : undefined;
                const exactPath = path && paths.find(p => p === path || path.endsWith('/' + p));
                // Only reveal already-authorized relative filenames, never arbitrary input.
                const target = exactPath && /^[a-zA-Z0-9_./-]{1,180}$/.test(exactPath) ? ' · ' + exactPath : '';
                if (typeof b.id === 'string' && tools.size < 200)
                    tools.set(b.id, label);
                safeEmit('[Claude] ' + label + target);
            }
            else if (data.type === 'user' && b.type === 'tool_result' && typeof b.tool_use_id === 'string') {
                const label = tools.get(b.tool_use_id);
                if (label) {
                    tools.delete(b.tool_use_id);
                    safeEmit('[Claude] ' + label + ' · ' + (b.is_error === true ? 'error' : 'respuesta recibida'));
                }
            }
            else if (data.type === 'assistant' && b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
                for (const message of assistantLogMessages(b.text))
                    safeEmit(message);
            }
        }
    }
    function feed(text) { pending += text; let i; while ((i = pending.indexOf('\n')) >= 0) {
        line(pending.slice(0, i));
        pending = pending.slice(i + 1);
    } }
    return {
        write(chunk) { if (!finished)
            feed(decoder.write(chunk)); },
        finish() { if (!finished) {
            finished = true;
            feed(decoder.end());
            if (pending.trim())
                line(pending);
            pending = '';
        } if (invalid || !result)
            throw Error('Claude stream missing or invalid final result'); return result; }
    };
}
