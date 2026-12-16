import { claudeUsagePrefix } from '@agent/contracts';
export const teamRoles = ['Diseño técnico', 'QA y pruebas', 'Seguridad y límites', 'Integración', 'Revisión de código'];
export function validateTeamCapacity(value) {
    if (!Number.isInteger(value) || value < 1 || value > 5)
        throw Error('Invalid agent capacity');
    return value;
}
const number = (id) => String(id).padStart(2, '0');
export function teamState(emit, id, state, label) {
    emit('[ACC] Agente ' + number(id) + ' | ' + state + ' | ' + label);
}
export function teamSink(emit, id) {
    return message => {
        // Raw usage must remain present exactly once for the existing project totals.
        // The tagged copy is for attribution only and cannot match the accounting prefix.
        if (message.startsWith(claudeUsagePrefix)) {
            emit(message);
            emit('[ACC] Agente ' + number(id) + ' | USAGE | ' + message);
            return;
        }
        const prefix = /^\[[^\]]+\] /.exec(message)?.[0] ?? '[ACC] ';
        const body = message.startsWith(prefix) ? message.slice(prefix.length) : message;
        const tagged = prefix + 'Agente ' + number(id) + ' | LOG | ';
        emit(tagged + body.slice(0, 400 - tagged.length));
    };
}
// All processes share the same cancellation signal via the caller. Wait for
// every reader to exit, including failures, before permitting any writer.
export async function runReviewTeam(capacity, run, emit) {
    validateTeamCapacity(capacity);
    if (capacity === 1)
        return '';
    const settled = await Promise.allSettled(teamRoles.slice(0, capacity).map(async (role, index) => {
        const id = index + 1;
        teamState(emit, id, 'RUNNING', role);
        try {
            const result = await run(role, teamSink(emit, id));
            if (typeof result !== 'string' || !result.trim())
                throw Error('Empty specialist response');
            teamState(emit, id, 'DONE', role);
            return { role, advice: result.slice(0, 3000) };
        }
        catch (error) {
            teamState(emit, id, 'FAILED', role);
            throw error;
        }
    }));
    if (settled.some(x => x.status === 'rejected'))
        throw Error('Claude specialist review failed; no writes authorized');
    return JSON.stringify(settled.flatMap(x => x.status === 'fulfilled' ? [x.value] : []));
}
