import { pathToFileURL } from 'node:url';
import { createPlanningBridge } from './modules/planning/planning-bridge.mjs';
import { createActivityBridge } from './modules/execution/activity-bridge.mjs';
import { createDiagnostics } from './modules/legacy/diagnostics.mjs';
import { createDispatch } from './protocol/dispatch.mjs';
import { createPublicServer } from './transport/public.mjs';
import { createAdminServer } from './transport/admin.mjs';
import { localPort } from './transport/http.mjs';
import { readMcpPorts, LOOPBACK } from './config/ports.mjs';
import { createUnifiedWorkspaceTools } from './modules/workspace/unified-tools.mjs';
import { createClaudeCoordinator } from './modules/claude/coordinator.mjs';
import { createClaudeWorker } from './modules/claude/worker.mjs';
import { unifiedSecret } from '@agent/contracts';
import { createUnifiedLinkClient } from './modules/workspace/unified-link-client.mjs';
export function createLab({ log = console.log, unifiedLink, unifiedExecution = false, claudeWorkspace, claudeBridgeKey, globalMode = false } = {}) {
    const planning = createPlanningBridge(), activity = createActivityBridge(), diagnostics = createDiagnostics(log);
    const localClaude = !!claudeWorkspace && !globalMode;
    if ((localClaude || globalMode) && (!unifiedLink || !unifiedExecution || !unifiedSecret(claudeBridgeKey)))
        throw Error('Claude requires local execution and bridge authorization');
    const claude = (localClaude || globalMode) ? { key: claudeBridgeKey, coordinator: createClaudeCoordinator(unifiedLink, activity, globalMode ? createClaudeWorker : createClaudeWorker(claudeWorkspace)) } : undefined;
    return { mcp: createPublicServer(createDispatch(planning, activity, diagnostics, !localClaude && unifiedLink ? createUnifiedWorkspaceTools(unifiedLink, Date.now, unifiedExecution ? activity : undefined) : undefined, localClaude), claude ? createDispatch(planning, activity, diagnostics, undefined, true) : undefined), admin: createAdminServer(activity, planning, diagnostics, claude) };
}
export function startMcp() {
    const key = process.env.ACC_UNIFIED_BRIDGE_KEY, unifiedExecution = process.env.ACC_UNIFIED_EXECUTION === '1', claudeWorkspace = process.env.ACC_CLAUDE_WORKSPACE, globalMode = process.env.ACC_GLOBAL_MODE === '1';
    delete process.env.ACC_GLOBAL_MODE;
    delete process.env.ACC_CLAUDE_WORKSPACE;
    delete process.env.ACC_UNIFIED_BRIDGE_KEY;
    delete process.env.ACC_UNIFIED_EXECUTION;
    if (unifiedExecution && !key)
        throw Error('Unified execution requires bridge key');
    const { mcp, admin } = createLab({ unifiedLink: key ? createUnifiedLinkClient(key) : undefined, unifiedExecution, claudeWorkspace, claudeBridgeKey: key, globalMode }), ports = readMcpPorts();
    mcp.listen(ports.mcp, LOOPBACK, () => console.log('MCP http://127.0.0.1:' + localPort(mcp) + '/mcp'));
    admin.listen(ports.admin, LOOPBACK, () => console.log('Local emitter http://127.0.0.1:' + localPort(admin)));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
    startMcp();
