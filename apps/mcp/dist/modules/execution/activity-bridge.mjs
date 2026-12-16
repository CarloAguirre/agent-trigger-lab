import { randomBytes } from 'node:crypto';
import { PILOT_EDT, pilotBase } from '@agent/contracts/pilot-targets';
import { stages, isRepository, isSha, validPaths } from '@agent/contracts';
import { contextWarningThreshold, observePayload, contextObservation } from '@agent/contracts/context-observation';
import { validWorkspaceDetails } from '@agent/contracts/workspace-details';
import { validWorkspaceView } from '@agent/contracts/workspace-view';
import { record, exact, hex, uuid, digest, matchesTicket } from '../../shared/security/tickets.mjs';
// Validate the same historical scope, retaining the original context object
// for delivery and observation. Typed binding metadata is never sent in its place.
function activityScope(value, now) {
    const c = record(value), general = c.schema === 2, a = record(c.activity);
    const projectId = c.projectId, repository = c.repository, base = c.base, expiresAt = c.expiresAt;
    if (!uuid(projectId) || typeof repository !== 'string' || !isSha(base) || typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + 600000 || Buffer.byteLength(JSON.stringify(c)) > 20000)
        throw Error('Invalid activity scope');
    if (general) {
        const activityId = c.activityId, maxActivities = c.maxActivities;
        if (!isRepository(repository) || !hex(c.edtSha) || !hex(c.proposalHash) || c.branch !== 'experiment/project-' + projectId || typeof activityId !== 'string' || activityId.length === 0 || activityId.length > 200 || a.id !== activityId || a.mode !== 'AGENT' || !validPaths(c.paths) || JSON.stringify(c.paths) !== JSON.stringify(a.paths) || typeof maxActivities !== 'number' || !Number.isSafeInteger(maxActivities) || maxActivities <= 0 || maxActivities > 100)
            throw Error('Invalid activity scope');
        return { projectId, repository, proposalHash: c.proposalHash, context: c, protocol: 2, activityKey: activityId, expiresAt, maxActivities };
    }
    const wbs = c.wbs;
    const rule = typeof wbs === 'string' && Object.hasOwn(stages, wbs) ? stages[wbs] : undefined;
    if (c.edtSha !== PILOT_EDT || !pilotBase(repository) || c.branch !== 'experiment/taskflow-' + projectId || typeof wbs !== 'string' || !rule || (wbs === 'T01.001' ? (base !== pilotBase(repository) || c.path !== 'packages/contracts/src/index.ts') : JSON.stringify(c.paths) !== JSON.stringify([...rule.required, ...rule.optional])))
        throw Error('Invalid activity scope');
    return { projectId, repository, proposalHash: c.proposalHash, context: c, protocol: 1, activityKey: wbs, expiresAt, maxActivities: 5 };
}
const viewMatches = (v, c) => v.projectId === c.projectId && v.proposalHash === c.proposalHash && v.repository === c.repository;
export function createActivityBridge({ now = Date.now, warningThreshold = contextWarningThreshold(process.env.AGENT_CONTEXT_WARNING_TOKENS) } = {}) {
    const threshold = contextWarningThreshold(warningThreshold);
    let job = null, session = null;
    const display = () => session?.protocol === 2 && session.view ? { workspace: structuredClone(session.view), contextObservation: contextObservation(session, threshold) } : {};
    const stopSession = (phase, reason = phase) => { if (session) {
        session.phase = phase;
        session.reason = reason;
        if (session.protocol === 2 && session.key && session.view)
            session.finalKey = session.key;
        delete session.key;
        if (job?.projectId === session.projectId)
            job = null;
    } };
    function checkSession() { if (session?.phase === 'ACTIVE' && (now() >= session.deadline || now() - session.lastSeen > 180000))
        stopSession('EXPIRED', now() >= session.deadline ? 'SESSION_DEADLINE' : 'HEARTBEAT_TIMEOUT'); }
    function sessionStatus(projectId) {
        checkSession();
        const busy = !!job && job.projectId !== projectId || session?.phase === 'ACTIVE' && session.projectId !== projectId;
        const authorizationPending = job?.projectId === projectId && job.protocol === 2 && !job.dispatched && session?.phase !== 'ACTIVE';
        return session?.projectId === projectId ? { phase: session.phase, reason: session.reason, lastSeen: session.lastSeen, deadline: session.deadline, delivered: session.sent.length, busy, ...(session.protocol === 2 ? { contextObservation: contextObservation(session, threshold), authorizationPending } : {}) } : { phase: 'NONE', busy, ...(job?.protocol === 2 && job.projectId === projectId ? { authorizationPending } : {}) };
    }
    function expire() { if (job && now() >= job.expiresAt)
        job = null; }
    function admin(d) {
        expire();
        checkSession();
        if (exact(d, ['action', 'details']) && d.action === 'workspace-details') {
            if (!validWorkspaceDetails(d.details))
                throw Error('Invalid workspace details');
            const details = d.details;
            if (job?.protocol !== 2 || !viewMatches(details, job) || !job.view || job.dispatched || session?.phase === 'ACTIVE')
                return { published: false };
            const view = job.view;
            if (details.activities.length !== view.activities.length || details.activities.some((a, i) => a.id !== view.activities[i].id || a.plan.mode !== view.activities[i].mode))
                throw Error('Details do not match workspace');
            job.details = structuredClone(details);
            return { published: true };
        }
        if (exact(d, ['action', 'view']) && d.action === 'workspace-view') {
            if (!validWorkspaceView(d.view))
                throw Error('Invalid workspace view');
            const v = d.view;
            let matched = false;
            if (job?.protocol === 2 && viewMatches(v, job)) {
                job.view = structuredClone(v);
                matched = true;
            }
            if (session?.phase === 'ACTIVE' && session.protocol === 2 && viewMatches(v, session)) {
                session.view = structuredClone(v);
                matched = true;
            }
            return { published: matched };
        }
        if (exact(d, ['action', 'projectId']) && uuid(d.projectId) && d.action === 'session-status')
            return sessionStatus(d.projectId);
        if (exact(d, ['action', 'projectId']) && uuid(d.projectId) && d.action === 'session-stop') {
            if (session?.projectId === d.projectId)
                stopSession('STOPPED');
            return sessionStatus(d.projectId);
        }
        if (exact(d, ['action', 'projectId']) && uuid(d.projectId) && d.action === 'session-reset') {
            if (session?.projectId === d.projectId && session.phase !== 'ACTIVE')
                session = null;
            return sessionStatus(d.projectId);
        }
        if (exact(d, ['action', 'context']) && d.action === 'start') {
            const scope = activityScope(d.context, now());
            if (job || session?.phase === 'ACTIVE' && (session.projectId !== scope.projectId || session.repository !== scope.repository || session.protocol !== scope.protocol || (scope.protocol === 2 && session.proposalHash !== scope.proposalHash)))
                throw Error('Invalid activity scope');
            const ticket = randomBytes(32).toString('hex');
            job = { ...scope, context: structuredClone(scope.context), key: digest(ticket), ticket, dispatched: false };
            return { ticket };
        }
        if (exact(d, ['action', 'projectId']) && d.action === 'cancel' && uuid(d.projectId)) {
            if (job?.projectId === d.projectId)
                job = null;
            return { cancelled: true };
        }
        throw Error('Invalid activity request');
    }
    function claim(ticket, protocol = 1) {
        expire();
        checkSession();
        if (!job || job.protocol !== protocol || (protocol === 2 && (!job.dispatched || session?.phase !== 'ACTIVE')) || !matchesTicket(ticket, job.key))
            throw Error('Unavailable');
        const c = job.context;
        job = null;
        if (protocol === 2 && session && session.projectId === c.projectId) {
            const measure = observePayload(c);
            session.bytes += measure.bytes;
            session.estimatedTokens += measure.estimatedTokens;
            session.claimed++;
        }
        return c;
    }
    function sessionCall(d, protocol = 1) {
        expire();
        checkSession();
        if (exact(d, ['action', 'code']) && d.action === 'arm') {
            if (!job || job.protocol !== protocol || job.dispatched || !matchesTicket(d.code, job.key) || session?.phase === 'ACTIVE')
                throw Error('Unavailable');
            const token = randomBytes(32).toString('hex');
            session = { projectId: job.projectId, repository: job.repository, protocol, proposalHash: job.proposalHash, maxActivities: job.maxActivities, key: digest(token), phase: 'ACTIVE', deadline: now() + 3000000, lastSeen: now(), startedAt: now(), sent: [], bytes: 0, estimatedTokens: 0, claimed: 0, ...(protocol === 2 && job.view ? { view: structuredClone(job.view) } : {}) };
            return { phase: 'ACTIVE', token, repository: session.repository, maxActivities: session.maxActivities, deadline: session.deadline, ...display(), ...(protocol === 2 && job.details ? { workspaceDetails: structuredClone(job.details) } : {}) };
        }
        if (protocol === 2 && exact(d, ['action', 'code']) && d.action === 'poll' && session?.protocol === 2 && session.phase !== 'ACTIVE' && session.finalKey && now() < session.deadline && matchesTicket(d.code, session.finalKey)) {
            delete session.finalKey;
            return { phase: 'STOPPED', ...display() };
        }
        if (!exact(d, ['action', 'code']) || session?.phase !== 'ACTIVE' || session.protocol !== protocol || !matchesTicket(d.code, session.key))
            return { phase: 'STOPPED' };
        if (d.action === 'stop') {
            stopSession('STOPPED');
            return { phase: 'STOPPED' };
        }
        if (d.action !== 'poll')
            throw Error('Invalid action');
        session.lastSeen = now();
        if (!job || job.projectId !== session.projectId || job.dispatched)
            return { phase: 'WAITING', ...display() };
        const activityKey = job.activityKey;
        if (session.sent.length >= session.maxActivities || session.sent.includes(activityKey)) {
            stopSession('STOPPED');
            return { phase: 'STOPPED' };
        }
        job.dispatched = true;
        session.sent.push(activityKey);
        return { phase: 'READY', repository: session.repository, wbs: job.context.wbs, activityId: activityKey, ticket: job.ticket, expiresAt: job.expiresAt, deadline: session.deadline, ...display() };
    }
    // Internal heartbeat does not dispatch or consume any activity.
    function heartbeat(code, protocol = 2) { expire(); checkSession(); if (session?.phase !== 'ACTIVE' || session.protocol !== protocol || !matchesTicket(code, session.key))
        return false; session.lastSeen = now(); return true; }
    return { admin, claim, sessionCall, heartbeat };
}
