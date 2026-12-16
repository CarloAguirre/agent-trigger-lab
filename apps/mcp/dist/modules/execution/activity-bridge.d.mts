import { type WorkspaceView, type WorkspaceDetails } from '@agent/contracts';
import { type Dict } from '../../shared/security/tickets.mjs';
type Protocol = 1 | 2;
type Options = {
    now?: () => number;
    warningThreshold?: number;
};
export declare function createActivityBridge({ now, warningThreshold }?: Options): {
    admin: (d: unknown) => {
        authorizationPending?: boolean | undefined;
        phase: string;
        busy: boolean;
    } | {
        published: boolean;
        ticket?: undefined;
        cancelled?: undefined;
    } | {
        ticket: string;
        published?: undefined;
        cancelled?: undefined;
    } | {
        cancelled: boolean;
        published?: undefined;
        ticket?: undefined;
    };
    claim: (ticket: unknown, protocol?: Protocol) => Dict;
    sessionCall: (d: unknown, protocol?: Protocol) => {
        workspaceDetails?: WorkspaceDetails | undefined;
        workspace: WorkspaceView;
        contextObservation: import("@agent/contracts/context-observation").ContextObservation;
        phase: string;
        token: string;
        repository: string;
        maxActivities: number;
        deadline: number;
    } | {
        workspaceDetails?: WorkspaceDetails | undefined;
        workspace?: undefined;
        contextObservation?: undefined;
        phase: string;
        token: string;
        repository: string;
        maxActivities: number;
        deadline: number;
    } | {
        workspace: WorkspaceView;
        contextObservation: import("@agent/contracts/context-observation").ContextObservation;
        phase: string;
    } | {
        workspace?: undefined;
        contextObservation?: undefined;
        phase: string;
    } | {
        workspace: WorkspaceView;
        contextObservation: import("@agent/contracts/context-observation").ContextObservation;
        phase: string;
        repository: string;
        wbs: unknown;
        activityId: string;
        ticket: string;
        expiresAt: number;
        deadline: number;
    } | {
        workspace?: undefined;
        contextObservation?: undefined;
        phase: string;
        repository: string;
        wbs: unknown;
        activityId: string;
        ticket: string;
        expiresAt: number;
        deadline: number;
    };
    heartbeat: (code: unknown, protocol?: Protocol) => boolean;
};
export {};
