import type {ProjectImportRequest,ProjectSummary} from '@agent/contracts';
import type {ProjectStore} from './project-workspace.mjs';
export function importProjectWorkbook(projects:ProjectStore,data:ProjectImportRequest):Promise<ProjectSummary>;
