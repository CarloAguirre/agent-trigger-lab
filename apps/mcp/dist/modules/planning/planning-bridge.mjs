import { randomBytes } from 'node:crypto';
import { validatePlan } from '@agent/contracts/planning';
import { validGeneralContext } from '@agent/contracts';
import { PILOT_EDT, pilotBase } from '@agent/contracts/pilot-targets';
export { PILOT_EDT, PILOT_SHA, eligiblePilot } from '@agent/contracts/pilot-targets';
import { record, exact, hex, uuid, digest, matchesTicket } from '../../shared/security/tickets.mjs';
const active = (phase) => phase === 'WAITING_CHAT' || phase === 'CLAIMED' || phase === 'RECEIVED';
const fail = () => { throw Error('Solicitud piloto inválida, vencida o no disponible'); };
export function createPlanningBridge({ now = Date.now, ttl = 600000 } = {}) {
    let job = null;
    function expire() { if (job && active(job.phase) && now() >= job.expiresAt) {
        job.phase = 'EXPIRED';
        delete job.context;
        delete job.proposal;
        delete job.key;
    } }
    function view(id) { expire(); if (!job || job.projectId !== id)
        return null; return { projectId: id, phase: job.phase, expiresAt: job.expiresAt, contextHash: job.contextHash }; }
    function start(value) {
        expire();
        const context = record(value), repository = record(context.repository);
        if (!uuid(context.projectId) || !hex(context.contextHash) || !(validGeneralContext(value) || (context.edtSha === PILOT_EDT && !!pilotBase(repository.name) && repository.branch === 'main' && repository.sha === pilotBase(repository.name) && Array.isArray(context.activities) && context.activities.length === 6 && context.schema !== 2)) || Buffer.byteLength(JSON.stringify(value)) > 100000)
            fail();
        if (job && active(job.phase))
            throw Error('Ya existe una solicitud activa. Cancélala o espera su vencimiento.');
        const ticket = randomBytes(32).toString('hex');
        // Keep the historical context unchanged, including schema-1 records without a discriminator.
        // The existing context policy checks the binding; the plan validator remains authoritative.
        job = { projectId: context.projectId, contextHash: context.contextHash, context: structuredClone(value), key: digest(ticket), phase: 'WAITING_CHAT', expiresAt: now() + ttl };
        return { ...view(job.projectId), ticket };
    }
    function authorize(ticket) { expire(); if (!job || !matchesTicket(ticket, job.key))
        return fail(); return job; }
    function claim(ticket, protocol = 1) {
        const current = authorize(ticket);
        if (!current.context || (current.context.schema === 2 ? 2 : 1) !== protocol || current.phase !== 'WAITING_CHAT')
            return fail();
        current.phase = 'CLAIMED';
        return structuredClone(current.context);
    }
    function submit(ticket, proposal, protocol = 1) {
        const current = authorize(ticket);
        if (!current.context || (current.context.schema === 2 ? 2 : 1) !== protocol || current.phase !== 'CLAIMED')
            return fail();
        try {
            validatePlan(current.context, proposal);
        }
        catch {
            current.phase = 'REJECTED';
            delete current.context;
            delete current.key;
            throw Error('Propuesta rechazada por el validador. No se reintentará automáticamente.');
        }
        current.proposal = structuredClone(proposal);
        current.phase = 'RECEIVED';
        delete current.context;
        delete current.key;
        return { phase: 'RECEIVED', contextHash: current.contextHash };
    }
    function cancel(id) { const s = view(id); if (!job || !s || !active(s.phase))
        return s; job.phase = 'CANCELLED'; delete job.context; delete job.proposal; delete job.key; return view(id); }
    function result(id) { const s = view(id); return s?.phase === 'RECEIVED' && job ? { ...s, proposal: structuredClone(job.proposal) } : s; }
    function finish(id, contextHash) { const s = view(id); if (!job || s?.phase !== 'RECEIVED' || s.contextHash !== contextHash)
        return fail(); job.phase = 'REGISTERED'; delete job.proposal; return view(id); }
    function admin(data) {
        if (exact(data, ['action', 'context']) && data.action === 'start')
            return start(data.context);
        const projectId = record(data).projectId;
        if (!uuid(projectId))
            return fail();
        if (exact(data, ['action', 'projectId']) && data.action === 'status')
            return result(projectId);
        if (exact(data, ['action', 'projectId']) && data.action === 'cancel')
            return cancel(projectId);
        if (exact(data, ['action', 'projectId', 'contextHash']) && data.action === 'finish')
            return finish(projectId, data.contextHash);
        return fail();
    }
    return { admin, claim, submit };
}
