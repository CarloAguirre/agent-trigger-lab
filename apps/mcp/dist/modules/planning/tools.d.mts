import type { createPlanningBridge } from './planning-bridge.mjs';
import { type RpcReply } from '../../protocol/reply.mjs';
export declare function planningTool(bridge: ReturnType<typeof createPlanningBridge>, name: string, args: unknown): RpcReply | undefined;
