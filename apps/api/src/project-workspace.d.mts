import type {ProjectDetail,ProjectSummary} from '@agent/contracts';
export interface ProjectStore {
 get(id:string):ProjectDetail;
 list():ProjectSummary[];
 save(input:{name:string;filename:string;digest:string;parsed:Pick<ProjectDetail,'activities'|'stages'|'assumptions'|'weekly'|'warnings'|'headerRow'>}):ProjectDetail;
}
export function createProjects(root:string):ProjectStore;
