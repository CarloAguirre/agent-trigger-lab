import { type RpcReply } from './reply.mjs';
import type { createPlanningBridge } from '../modules/planning/planning-bridge.mjs';
import type { createActivityBridge } from '../modules/execution/activity-bridge.mjs';
import type { createDiagnostics } from '../modules/legacy/diagnostics.mjs';
import type { Dict } from '../shared/security/tickets.mjs';
import { createUnifiedWorkspaceTools } from '../modules/workspace/unified-tools.mjs';
export declare function createDispatch(planning: ReturnType<typeof createPlanningBridge>, activity: ReturnType<typeof createActivityBridge>, diagnostics: ReturnType<typeof createDiagnostics>, unified?: ReturnType<typeof createUnifiedWorkspaceTools>, pstackOnly?: boolean): (method: string, params: Dict) => Promise<RpcReply>;
