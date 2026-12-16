import { type MultiAgentBinding, type MultiAuthorizedActivity } from '@agent/contracts';
export declare class MultiSessionError extends Error {
    readonly code: string;
    constructor(code: string);
}
/** Runtime-only registry, not a public tool. The trusted coordinator must issue
 * each bootstrap, attach persisted reservations, and durably claim the lease.
 * No shared dispatch/view keys and no restoration of live credentials on restart.
 */
export declare function createMultiSessionRegistry({ now, maxConcurrent, heartbeatMs }?: {
    now?: () => number;
    maxConcurrent?: 1 | 2;
    heartbeatMs?: number;
}): {
    issue: (binding: MultiAgentBinding, expiresAt: number) => {
        sessionId: `${string}-${string}-${string}-${string}-${string}`;
        bootstrap: string;
    };
    bind: (id: string, bootstrap: unknown) => {
        sessionId: string;
        dispatchKey: string;
        viewKey: string;
        binding: MultiAgentBinding;
    };
    probeDispatch: (id: string, dispatchKey: unknown) => {
        deliveryProtocol: number;
        sessionId: string;
        phase: string;
    };
    attach: (id: string, context: MultiAuthorizedActivity) => void;
    heartbeat: (id: string, viewKey: unknown) => {
        sessionId: string;
        agentId: string;
        phase: string;
        activityId: string | null;
        dispatchLeaseId: string | null;
    };
    claim: (id: string, dispatchKey: unknown, leaseId: string, commitClaim: (context: MultiAuthorizedActivity) => Promise<boolean>) => Promise<MultiAuthorizedActivity>;
    complete: (id: string, leaseId: string) => void;
    expire: () => {
        sessionId: string;
        agentId: string;
        executionId: string;
    }[];
    stop: () => void;
    status: () => {
        sessionId: string;
        agentId: string;
        provider: import("@agent/contracts").AgentProviderKind;
        phase: "ISSUED" | "BOUND" | "REVOKED";
        panelReady: boolean;
        activityId: string | null;
    }[];
    stopFromPanel: (id: string, viewKey: unknown) => {
        dispatchRevoked: boolean;
    };
    reset: (executionId: string) => {
        reset: boolean;
    };
};
