import { type UnifiedPlanningContext, type ClaudeLocalEvidence } from '@agent/contracts';
import type { ProgressSink } from './progress.mjs';
import { type Command } from './process.mjs';
export interface ClaudeActivity {
    schema: 2;
    projectId: string;
    proposalHash: string;
    repository: string;
    branch: string;
    base: string;
    activityId: string;
    paths: string[];
    expiresAt: number;
    activity: Record<string, unknown>;
}
export declare function validClaudeActivity(value: unknown): value is ClaudeActivity;
export declare function repositoryFromOrigin(origin: string): string | null;
export declare function changedPaths(status: string, allowed: string[]): string[];
export declare function npmValidationProfile(locked: boolean): ClaudeLocalEvidence['profile'];
export declare function npmInstallArgs(profile: ClaudeLocalEvidence['profile']): string[];
export interface ClaudeWorker {
    plan(input: UnifiedPlanningContext, signal: AbortSignal, deadline: number, emit?: ProgressSink): Promise<unknown>;
    develop(input: ClaudeActivity, signal: AbortSignal, authorize: () => Promise<void>, publishEvidence: (proof: ClaudeLocalEvidence) => void, emit?: ProgressSink, maxAgents?: number): Promise<{
        commit: string;
        attempts: number;
        tdd: string;
    }>;
}
export declare function createClaudeWorker(folder: string, command?: Command): ClaudeWorker;
