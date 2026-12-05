// Resolve types through the compiled package boundary, not sibling TypeScript sources.
import type {ProjectDetail,GithubConfig,ValidatedPlan,GeneralHistoryEntry,GeneralSelection} from '@agent/contracts';
export function isSha(value:unknown):value is string;
export function isProjectId(value:unknown):value is string;
export function isRepository(value:unknown):value is string;
export function isBranch(value:unknown):value is string;
export function isWorkflow(value:unknown):boolean;
export function projectEligible(project:ProjectDetail,github:GithubConfig|undefined):boolean;
export function safePath(value:unknown):value is string;
export function validPaths(value:unknown):value is string[];
export function genericChanges(paths:unknown,files:unknown):boolean;
export function selectGeneral(project:ProjectDetail,plan:ValidatedPlan,history:GeneralHistoryEntry[]):GeneralSelection;
