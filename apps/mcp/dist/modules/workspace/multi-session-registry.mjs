import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { isRepository, isSha, validPaths } from '@agent/contracts';
const uuid = (v) => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hex = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const key = () => randomBytes(32).toString('hex');
const digest = (v) => createHash('sha256').update(v).digest();
const matches = (v, d) => hex(v) && !!d && timingSafeEqual(digest(v), d);
export class MultiSessionError extends Error {
    code;
    constructor(code) {
        super(code);
        this.code = code;
    }
}
function requireSession(condition, code = 'SESSION_INVALID') { if (!condition)
    throw new MultiSessionError(code); }
function validBinding(b) {
    return uuid(b.projectId) && uuid(b.executionId) && hex(b.proposalHash) && isRepository(b.repository) && typeof b.agentId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(b.agentId) && ['chatgpt', 'claude', 'codex'].includes(b.provider) && Object.keys(b).length === 6;
}
function sameRun(a, b) { return a.projectId === b.projectId && a.executionId === b.executionId && a.proposalHash === b.proposalHash && a.repository === b.repository; }
function sameBinding(a, b) { return sameRun(a, b) && a.agentId === b.agentId && a.provider === b.provider; }
function validContext(c, b, now, sessionExpiry) {
    const l = c.lease, a = c.activity;
    const branch = 'experiment/activity-' + b.projectId + '/' + createHash('sha256').update(a.id).digest('hex') + '/' + l.attempt;
    return sameBinding(c, b) && uuid(l.leaseId) && l.agentId === b.agentId && l.activityId === a.id && Number.isSafeInteger(l.attempt) && l.attempt > 0 && isSha(l.baseSha) && l.branch === branch && Number.isSafeInteger(l.expiresAt) && l.expiresAt > now && l.expiresAt <= sessionExpiry && a.mode === 'AGENT' && !a.blockers.length && validPaths(a.paths);
}
/** Runtime-only registry, not a public tool. The trusted coordinator must issue
 * each bootstrap, attach persisted reservations, and durably claim the lease.
 * No shared dispatch/view keys and no restoration of live credentials on restart.
 */
export function createMultiSessionRegistry({ now = Date.now, maxConcurrent = 2, heartbeatMs = 90000 } = {}) {
    const sessions = new Map();
    let closed = false, claimsInFlight = 0;
    requireSession((maxConcurrent === 1 || maxConcurrent === 2) && Number.isSafeInteger(heartbeatMs) && heartbeatMs > 0 && heartbeatMs <= 120000);
    function live(s) { return !closed && s.phase === 'BOUND' && now() < s.expiresAt && now() - s.lastSeen <= heartbeatMs; }
    function revoke(s) { s.phase = 'REVOKED'; delete s.bootstrap; delete s.dispatch; delete s.view; delete s.pending; }
    function expire() {
        const lost = [...sessions.values()].filter(s => s.phase === 'ISSUED' ? now() >= s.expiresAt : s.phase === 'BOUND' && !live(s));
        // A lost session invalidates further dispatch across the execution. The
        // coordinator must reconcile already delivered work before issuing new grants.
        if (lost.length) {
            for (const s of sessions.values())
                revoke(s);
            closed = true;
        }
        return lost.map(s => ({ sessionId: s.id, agentId: s.binding.agentId, executionId: s.binding.executionId }));
    }
    function issue(binding, expiresAt) {
        expire();
        requireSession(!closed && validBinding(binding) && Number.isSafeInteger(expiresAt) && expiresAt > now() && expiresAt <= now() + 3600000);
        const existing = [...sessions.values()];
        requireSession(existing.length < maxConcurrent && existing.every(s => sameRun(s.binding, binding) && s.binding.agentId !== binding.agentId));
        const bootstrap = key(), id = randomUUID();
        sessions.set(id, { id, binding: structuredClone(binding), bootstrap: digest(bootstrap), expiresAt, lastSeen: now(), panelReady: false, dispatchVerified: false, phase: 'ISSUED', used: new Set() });
        return { sessionId: id, bootstrap };
    }
    function bind(id, bootstrap) {
        expire();
        const s = sessions.get(id);
        requireSession(s && s.phase === 'ISSUED' && matches(bootstrap, s.bootstrap));
        const dispatchKey = key(), viewKey = key();
        s.phase = 'BOUND';
        delete s.bootstrap;
        s.dispatch = digest(dispatchKey);
        s.view = digest(viewKey);
        s.lastSeen = now();
        return { sessionId: id, dispatchKey, viewKey, binding: structuredClone(s.binding) };
    }
    function session(id, credential, kind) {
        expire();
        const s = sessions.get(id);
        requireSession(s && live(s), 'SESSION_NOT_LIVE');
        requireSession(matches(credential, s[kind]), 'SESSION_CREDENTIAL_INVALID');
        return s;
    }
    // Same app-only dispatch tool and argument shape, but a session ID is a
    // reserved preflight marker, never a lease or a development authorization.
    function probeDispatch(id, dispatchKey) {
        const s = session(id, dispatchKey, 'dispatch');
        requireSession(!s.pending && !s.used.size, 'PREFLIGHT_NOT_IDLE');
        s.dispatchVerified = true;
        s.lastSeen = now();
        return { deliveryProtocol: 1, sessionId: id, phase: 'PREFLIGHT_OK' };
    }
    function attach(id, context) {
        expire();
        const s = sessions.get(id);
        requireSession(s && live(s) && s.panelReady && s.dispatchVerified, 'ATTACH_PANEL_NOT_READY');
        requireSession(!s.pending && !s.used.has(context.lease.leaseId) && context.lease.leaseId !== id && validContext(context, s.binding, now(), s.expiresAt), 'ATTACH_CONTEXT_INVALID');
        requireSession(![...sessions.values()].some(x => x.pending && (x.pending.context.lease.leaseId === context.lease.leaseId || x.pending.context.lease.activityId === context.lease.activityId)));
        s.pending = { context: structuredClone(context), state: 'READY', announced: false };
    }
    function heartbeat(id, viewKey) {
        const s = session(id, viewKey, 'view');
        s.lastSeen = now();
        s.panelReady = s.dispatchVerified;
        const p = s.pending;
        let dispatchLeaseId = null;
        if (p?.state === 'READY' && !p.announced && now() < p.context.lease.expiresAt) {
            p.announced = true;
            dispatchLeaseId = p.context.lease.leaseId;
        }
        return { sessionId: s.id, agentId: s.binding.agentId, phase: p?.state ?? 'IDLE', activityId: p?.context.activity.id ?? null, dispatchLeaseId };
    }
    async function claim(id, dispatchKey, leaseId, commitClaim) {
        const s = session(id, dispatchKey, 'dispatch'), p = s.pending;
        requireSession(s.panelReady && s.dispatchVerified && p && p.announced && p.state === 'READY' && p.context.lease.leaseId === leaseId && now() < p.context.lease.expiresAt, 'CLAIM_NOT_AUTHORIZED');
        p.state = 'CLAIMING';
        claimsInFlight++;
        try {
            // Do not return a context until the backend has committed its claim CAS.
            requireSession(await commitClaim(structuredClone(p.context)));
            requireSession(live(s) && s.pending === p && now() < p.context.lease.expiresAt);
            p.state = 'CLAIMED';
            s.used.add(p.context.lease.leaseId);
            return structuredClone(p.context);
        }
        catch {
            // Ambiguous backend outcome: all further dispatch is fenced.
            stop();
            throw new MultiSessionError('CLAIM_NOT_CONFIRMED: reconciliation required');
        }
        finally {
            claimsInFlight--;
        }
    }
    function complete(id, leaseId) {
        expire();
        const s = sessions.get(id);
        requireSession(s && live(s) && s.pending?.state === 'CLAIMED' && s.pending.context.lease.leaseId === leaseId);
        delete s.pending;
    }
    function stop() { closed = true; for (const s of sessions.values())
        revoke(s); }
    function reset(executionId) {
        requireSession(uuid(executionId) && closed && claimsInFlight === 0 && sessions.size > 0 && [...sessions.values()].every(s => s.phase === 'REVOKED' && s.binding.executionId === executionId));
        sessions.clear();
        closed = false;
        return { reset: true };
    }
    function status() { expire(); return [...sessions.values()].map(s => ({ sessionId: s.id, agentId: s.binding.agentId, provider: s.binding.provider, phase: s.phase, panelReady: s.phase === 'BOUND' && s.panelReady, activityId: s.pending?.context.activity.id ?? null })); }
    function stopFromPanel(id, viewKey) { session(id, viewKey, 'view'); stop(); return { dispatchRevoked: true }; }
    return { issue, bind, probeDispatch, attach, heartbeat, claim, complete, expire, stop, status, stopFromPanel, reset };
}
