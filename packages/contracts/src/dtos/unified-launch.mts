// The operator selects this scope before Play. A model proposal cannot enlarge it.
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
