import { type UnifiedExecutionStart, type UnifiedLinkReply, type UnifiedLaunchStatus, type UnifiedPlanningContext } from '@agent/contracts';
export interface UnifiedLinkClient {
    link(id: string, bootstrap: string): Promise<UnifiedLinkReply>;
    status(id: string, session: string): Promise<UnifiedLaunchStatus>;
    context(id: string, session: string): Promise<UnifiedPlanningContext>;
    submit(id: string, session: string, proposal: unknown): Promise<UnifiedLaunchStatus>;
    start?(id: string, session: string): Promise<UnifiedExecutionStart>;
    stop?(id: string, session: string): Promise<UnifiedLaunchStatus>;
}
export declare function createUnifiedLinkClient(key: string, request?: typeof fetch): UnifiedLinkClient;
