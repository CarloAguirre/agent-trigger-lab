import type {ProjectImportRequest,ProjectSummary} from '@agent/contracts';
import type {ProjectStore,ProjectSnapshotInput} from './project-workspace.mjs';
export function importProjectWorkbook(projects:ProjectStore,data:ProjectImportRequest):Promise<ProjectSummary>;
export function readProjectWorkbook(data:ProjectImportRequest):Promise<ProjectSnapshotInput>;
