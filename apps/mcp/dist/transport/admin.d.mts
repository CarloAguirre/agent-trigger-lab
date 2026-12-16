import http from 'node:http';
import type { createClaudeCoordinator } from '../modules/claude/coordinator.mjs';
import type { createActivityBridge } from '../modules/execution/activity-bridge.mjs';
import type { createPlanningBridge } from '../modules/planning/planning-bridge.mjs';
import type { createDiagnostics } from '../modules/legacy/diagnostics.mjs';
export declare function createAdminServer(activity: ReturnType<typeof createActivityBridge>, planning: ReturnType<typeof createPlanningBridge>, diagnostics: ReturnType<typeof createDiagnostics>, claude?: {
    key: string;
    coordinator: ReturnType<typeof createClaudeCoordinator>;
}): http.Server<typeof http.IncomingMessage, typeof http.ServerResponse>;
