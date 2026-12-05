import type {ProjectDetail,ProjectSummary} from '@agent/contracts';
export interface ProjectSnapshotInput {name:string;filename:string;digest:string;parsed:Pick<ProjectDetail,'activities'|'stages'|'assumptions'|'weekly'|'warnings'|'headerRow'>}
export interface ProjectStore {
 get(id:string):ProjectDetail;
 list():ProjectSummary[];
 save(input:ProjectSnapshotInput):ProjectDetail;
}
export function createProjects(root:string):ProjectStore;
export function buildProjectSnapshot(input:ProjectSnapshotInput):ProjectDetail;
export function summarize(project:ProjectDetail):ProjectSummary;
