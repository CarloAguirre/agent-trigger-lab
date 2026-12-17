// Server-derived bounded scope, authorized by Play. A model proposal cannot enlarge it.
export interface UnifiedLaunchScope {
 files: string[];
 directories: string[];
 maxAgentActivities: number;
}
export interface UnifiedLaunchGrant {
 schema: 1;
 id: string;
 projectId: string;
 contextHash: string;
 edtSha: string;
 repository: string;
 baseBranch: string;
 baseSha: string;
 developmentBranch: string;
 workflowId: number;
 workflowPath: string;
 methodologyCommit: string;
 scope: UnifiedLaunchScope;
 issuedAt: number;
 expiresAt: number;
}
export interface UnifiedLaunchDecision {
 proposalHash: string;
 agentActivityIds: string[];
 humanActivityIds: string[];
}

export type UnifiedLaunchPhase='WAITING_LINK'|'LINKED'|'PLAN_VALIDATED'|'RUNNING'|'PAUSED'|'STOPPED'|'EXPIRED';
export type ClaudeEfficiency='ECONOMY'|'BALANCED'|'DEEP';
export interface ExecutionProfile {parallel?:true;postgres?:true;efficiency?:Exclude<ClaudeEfficiency,'BALANCED'>;agent:'DESKTOP'|'CLAUDE';localCd:boolean;integrationPr:boolean;maxAgents?:number}
export interface UnifiedLaunchStatus {
 profile?:ExecutionProfile;
 launchId:string;
 projectId:string;
 phase:UnifiedLaunchPhase;
 version:number;
 expiresAt:number;
 proposalHash:string|null;
}

export type UnifiedLaunchRequest=Record<string,never>|{profile:ExecutionProfile};
export interface UnifiedLaunchResponse {status:UnifiedLaunchStatus;prompt:string}
export interface UnifiedLaunchStatusResponse {status:UnifiedLaunchStatus|null}
