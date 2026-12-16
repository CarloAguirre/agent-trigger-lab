import { type ClaudeLocalEvidence } from '@agent/contracts';
import type { UnifiedLinkClient } from '../workspace/unified-link-client.mjs';
import type { createActivityBridge } from '../execution/activity-bridge.mjs';
import { type ClaudeWorker } from './worker.mjs';
type Bridge = ReturnType<typeof createActivityBridge>;
type Log = (message: string) => void;
export declare function createClaudeCoordinator(client: UnifiedLinkClient, activity: Bridge, worker: ClaudeWorker | ((workspace: string) => ClaudeWorker), { log, pollMs }?: {
    log?: Log;
    pollMs?: number;
}): {
    start: (value: unknown) => {
        accepted: boolean;
    };
    stop: () => Promise<void>;
    evidence: (scope: unknown) => ClaudeLocalEvidence | null;
    progress: (id: string, after: number) => {
        events: {
            seq: number;
            at: number;
            message: string;
            activityId: string | null;
        }[];
        cursor: number;
    };
    busy: () => boolean;
};
export {};
