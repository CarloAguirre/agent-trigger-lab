import type { createActivityBridge } from './activity-bridge.mjs';
import { type RpcReply } from '../../protocol/reply.mjs';
export declare function executionTool(bridge: ReturnType<typeof createActivityBridge>, name: string, args: unknown): RpcReply | undefined;
