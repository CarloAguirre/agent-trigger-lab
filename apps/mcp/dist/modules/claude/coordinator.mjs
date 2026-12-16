import { isAbsolute } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { unifiedId, unifiedSecret, validUnifiedStatus, validUnifiedPlanningContext, validClaudeLocalScope, matchesClaudeLocalEvidence } from '@agent/contracts';
import { validatePlan } from '@agent/contracts/planning';
import { exact, record } from '../../shared/security/tickets.mjs';
import { createClaudeProgress } from './progress.mjs';
import { validClaudeActivity } from './worker.mjs';
// This is a trusted local host, not an MCP tool callable by a model.
// It consumes the same one-time Play grant, reviewed snapshot, and activity
// tickets as Desktop. No second scheduler, no model-visible relay secrets.
export function createClaudeCoordinator(client, activity, worker, { log = console.log, pollMs = 3000 } = {}) {
    if (!client.start || !client.stop)
        throw Error('Claude requires execution-authorized ACC runtime');
    const progress = createClaudeProgress();
    const proofs = new Map();
    function evidence(scope) { if (!validClaudeLocalScope(scope))
        throw Error('Invalid local evidence scope'); const p = proofs.get(scope.projectId + ':' + scope.commit); return matchesClaudeLocalEvidence(p, scope) ? structuredClone(p) : null; }
    let active = null;
    async function run(launchId, bootstrap, controller, selectedWorker, emit) {
        const signal = controller.signal;
        let session, token, monitor, checking = false, finished = false, normal = false;
        let binding;
        let stage = 'link';
        let currentEmit = emit;
        function assertLive() { if (signal.aborted || !binding || Date.now() >= binding.expiresAt)
            throw Error('Launch stopped or expired'); }
        async function verify(requireRunning = false) {
            assertLive();
            if (!session)
                throw Error('Session unavailable');
            const s = await client.status(launchId, session);
            if (!validUnifiedStatus(s) || s.projectId !== binding.projectId || s.launchId !== launchId || s.expiresAt !== binding.expiresAt || ['STOPPED', 'EXPIRED', 'PAUSED'].includes(s.phase) || requireRunning && (s.phase !== 'RUNNING' || s.proposalHash !== binding.proposalHash))
                throw Error('Launch no longer authorized');
            assertLive();
            if (token && !activity.heartbeat(token, 2))
                throw Error('Execution session revoked');
            return s;
        }
        try {
            const linked = await client.link(launchId, bootstrap);
            if (!validUnifiedStatus(linked.status) || linked.status.launchId !== launchId || !unifiedSecret(linked.session) || !['LINKED', 'PLAN_VALIDATED'].includes(linked.status.phase))
                throw Error('Invalid local launch');
            binding = linked.status;
            session = linked.session;
            assertLive();
            emit('[ACC] Workspace autorizado');
            monitor = setInterval(() => { if (checking || finished || signal.aborted)
                return; checking = true; void verify().catch(() => controller.abort()).finally(() => { checking = false; }); }, pollMs);
            monitor.unref?.();
            stage = 'context';
            const snapshot = await client.context(launchId, session);
            if (!validUnifiedPlanningContext(snapshot) || snapshot.context.projectId !== binding.projectId)
                throw Error('Invalid planning context');
            if (binding.phase === 'LINKED') {
                stage = 'planning';
                log('Claude Code: planning scoped EDT with Pstack.');
                emit('[ACC] Planificando EDT con Pstack');
                const proposal = await selectedWorker.plan(snapshot, signal, binding.expiresAt, emit);
                const plan = validatePlan(snapshot.context, proposal);
                await verify();
                stage = 'submit plan';
                const validated = await client.submit(launchId, session, proposal);
                if (!validUnifiedStatus(validated) || validated.launchId !== launchId || validated.projectId !== binding.projectId || validated.expiresAt !== binding.expiresAt || validated.phase !== 'PLAN_VALIDATED' || validated.proposalHash !== plan.proposalHash)
                    throw Error('Plan not confirmed');
                binding = validated;
                emit('[ACC] Plan validado');
            }
            await verify();
            stage = 'start runner';
            const started = await client.start(launchId, session);
            if (!validUnifiedStatus(started.status) || started.status.launchId !== launchId || started.status.projectId !== binding.projectId || started.status.expiresAt !== binding.expiresAt || started.status.phase !== 'RUNNING' || started.status.proposalHash !== binding.proposalHash)
                throw Error('Execution start not confirmed');
            binding = started.status;
            if (started.ticket === null) {
                // Existing reconcile-only path owns the outstanding commit. Do not
                // silently reissue or stop a runner already checking evidence.
                if (started.runnerPhase === 'RECONCILING') {
                    normal = true;
                    return;
                }
                log('Claude Code: runner did not issue an activity; inspect roadmap for required intervention or completed work.');
                emit('[ACC] Sin actividad autorizada; consulta el roadmap');
                return;
            }
            if (!unifiedSecret(started.ticket))
                throw Error('Invalid first activity ticket');
            const armed = record(activity.sessionCall({ action: 'arm', code: started.ticket }, 2));
            if (armed.phase !== 'ACTIVE' || armed.repository !== snapshot.context.repository.name || !unifiedSecret(armed.token))
                throw Error('Session not armed');
            token = armed.token;
            const seen = new Set();
            while (!signal.aborted) {
                assertLive();
                // Poll only outside model execution. Heartbeats keep the session live
                // without dispatching another job while the current worker is running.
                const reply = record(activity.sessionCall({ action: 'poll', code: token }, 2));
                if (reply.phase === 'STOPPED') {
                    normal = true;
                    currentEmit('[ACC] Sesión finalizada; consulta el roadmap');
                    break;
                }
                if (reply.phase === 'WAITING') {
                    await delay(pollMs, undefined, { signal });
                    continue;
                }
                if (reply.phase !== 'READY' || reply.repository !== snapshot.context.repository.name || !unifiedSecret(reply.ticket) || typeof reply.activityId !== 'string' || seen.has(reply.activityId))
                    throw Error('Invalid or duplicate activity offer');
                await verify(true);
                stage = 'claim activity';
                const context = activity.claim(reply.ticket, 2);
                if (!validClaudeActivity(context) || context.projectId !== binding.projectId || context.proposalHash !== binding.proposalHash || context.repository !== snapshot.context.repository.name || context.activityId !== reply.activityId)
                    throw Error('Activity does not match reviewed plan');
                seen.add(context.activityId);
                currentEmit = (message) => emit(message, context.activityId);
                const wbs = typeof context.activity.wbs === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(context.activity.wbs) ? context.activity.wbs : String(seen.size);
                currentEmit('[ACC] Actividad ' + wbs + ' · desarrollo autorizado');
                if (Array.isArray(context.activity.principles))
                    for (const principle of context.activity.principles)
                        if (typeof principle === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(principle))
                            currentEmit('[Pstack] Principio previsto: ' + principle);
                stage = 'local implementation and validation';
                log('Claude Code: implementing one authorized activity; local checks before publication.');
                const outcome = await selectedWorker.develop(context, signal, async () => { await verify(true); }, proof => { assertLive(); const scope = { projectId: context.projectId, activityId: context.activityId, proposalHash: context.proposalHash, repository: context.repository, branch: context.branch, base: context.base, commit: proof.commit }; if (!matchesClaudeLocalEvidence(proof, scope) || proof.completedAt > context.expiresAt || proof.completedAt > Date.now())
                    throw Error('Invalid local validation proof'); if (proofs.size >= 100)
                    proofs.delete(proofs.keys().next().value); proofs.set(scope.projectId + ':' + scope.commit, structuredClone(proof)); }, currentEmit, binding.profile?.maxAgents ?? 1);
                if (!/^[a-f0-9]{40}$/.test(outcome.commit))
                    throw Error('Worker returned no verified commit');
                log('Claude Code: published scoped commit ' + outcome.commit.slice(0, 7) + '; waiting for ACC verification.');
                currentEmit('[ACC] Commit ' + outcome.commit.slice(0, 7) + ' publicado; esperando verificación');
                // Only the general runner can authorize another activity after CI.
            }
        }
        catch (e) {
            // Do not print arbitrary model output, command stderr, or authorization tokens.
            const known = ['Local workspace contains uncommitted changes; preserve them before Play', 'Local HEAD does not match authorized SHA; synchronize before Play', 'GitHub origin differs from ACC', 'Authorized SHA changed', 'Local integration branch has diverged; preserve local commits', 'Claude local validation requires npm build/test scripts', 'Install failed', 'Baseline build or tests are failing; no unverified repair', 'Local build/test failed after bounded repair attempts; no push', 'Claude execution not confirmed or permissions denied', 'Claude Code returned a nonzero exit code; check authentication and permissions', 'Executable not found: claude', 'Executable not found: git', 'Executable not found: node', 'npm CLI not found alongside Node', 'Command cancelled, expired or exceeded output limit', 'Change outside exact activity scope', 'Execution session revoked', 'Launch no longer authorized', 'Launch stopped or expired', 'Planning changed repository', 'Native executable failed to start', 'Claude specialist review failed; no writes authorized', 'Read-only team changed repository', 'Invalid agent capacity'];
            const message = e instanceof Error && known.includes(e.message) ? e.message : 'Unconfirmed operation; inspect local configuration and runner state.';
            log('Claude Code: stopped at ' + stage + ' · ' + message);
            currentEmit('[ACC] Detenido en ' + stage + ' · ' + message);
        }
        finally {
            finished = true;
            if (monitor)
                clearInterval(monitor);
            if (token && !normal)
                try {
                    activity.sessionCall({ action: 'stop', code: token }, 2);
                }
                catch { }
            if (session && (!normal || token))
                try {
                    await client.stop(launchId, session);
                }
                catch { /* revoked or ambiguous: never replay */ }
        }
    }
    function start(value) {
        if (active || !exact(value, typeof worker === 'function' ? ['launchId', 'bootstrap', 'workspace'] : ['launchId', 'bootstrap']) || !unifiedId(value.launchId) || !unifiedSecret(value.bootstrap))
            throw Error('Local Claude launch unavailable');
        if (typeof worker === 'function' && (typeof value.workspace !== 'string' || !isAbsolute(value.workspace) || value.workspace.length > 1000 || /[\x00-\x1f]/.test(value.workspace)))
            throw Error('Invalid paired workspace');
        const selectedWorker = typeof worker === 'function' ? worker(value.workspace) : worker;
        const controller = new AbortController(), job = { controller, completion: Promise.resolve() };
        active = job;
        job.completion = run(value.launchId, value.bootstrap, controller, selectedWorker, progress.begin(value.launchId)).finally(() => { if (active === job)
            active = null; });
        return { accepted: true };
    }
    async function stop() { const job = active; if (job) {
        job.controller.abort();
        await job.completion;
    } }
    return { start, stop, evidence, progress: progress.read, busy: () => active !== null };
}
