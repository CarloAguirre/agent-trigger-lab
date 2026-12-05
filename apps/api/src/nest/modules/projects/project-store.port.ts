import type {ProjectDetail,ProjectSummary,ProjectImportRequest} from '@agent/contracts';

export const PROJECT_STORE=Symbol('PROJECT_STORE');
export interface ProjectStorePort {
 list():ProjectSummary[];
 get(id:string):ProjectDetail;
 importWorkbook(data:ProjectImportRequest):Promise<ProjectSummary>;
}
