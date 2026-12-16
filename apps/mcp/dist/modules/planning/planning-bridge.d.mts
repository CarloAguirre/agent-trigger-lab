import { type PlanningContext, type PlanningJob } from '@agent/contracts';
export { PILOT_EDT, PILOT_SHA, eligiblePilot } from '@agent/contracts/pilot-targets';
type Protocol = 1 | 2;
type JobView = Omit<PlanningJob, 'ticket'>;
export declare function createPlanningBridge({ now, ttl }?: {
    now?: () => number;
    ttl?: number;
}): {
    admin: (data: unknown) => JobView | {
        ticket: string;
        projectId?: string | undefined;
        phase?: "WAITING_CHAT" | "CLAIMED" | "RECEIVED" | "REGISTERED" | "CANCELLED" | "EXPIRED" | "REJECTED" | undefined;
        expiresAt?: number | undefined;
        contextHash?: string | undefined;
    } | null;
    claim: (ticket: unknown, protocol?: Protocol) => PlanningContext;
    submit: (ticket: unknown, proposal: unknown, protocol?: Protocol) => {
        phase: "RECEIVED";
        contextHash: string;
    };
};
