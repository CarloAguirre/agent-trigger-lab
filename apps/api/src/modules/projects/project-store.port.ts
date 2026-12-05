import type {ProjectDetail,ProjectSummary,ProjectImportRequest} from '@agent/contracts';

export const PROJECT_STORE=Symbol('PROJECT_STORE');
export interface ProjectStorePort {
 list():Promise<ProjectSummary[]>;
 get(id:string):Promise<ProjectDetail>;
 importWorkbook(data:ProjectImportRequest):Promise<ProjectSummary>;
}
