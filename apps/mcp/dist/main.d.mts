import { type Log } from './modules/legacy/diagnostics.mjs';
import { type UnifiedLinkClient } from './modules/workspace/unified-link-client.mjs';
export declare function createLab({ log, unifiedLink, unifiedExecution, claudeWorkspace, claudeBridgeKey, globalMode }?: {
    log?: Log;
    unifiedLink?: UnifiedLinkClient;
    unifiedExecution?: boolean;
    claudeWorkspace?: string;
    claudeBridgeKey?: string;
    globalMode?: boolean;
}): {
    mcp: import("http").Server<typeof import("http").IncomingMessage, typeof import("http").ServerResponse>;
    admin: import("http").Server<typeof import("http").IncomingMessage, typeof import("http").ServerResponse>;
};
export declare function startMcp(): void;
