import {api} from '../../../shared/services/http-client';
import {readWorkbook} from '../domain/read-workbook';
export const listProjects=()=>api('projects');
export const getProject=(id:string)=>api(`projects/${id}`);
export async function importProject(name:string,file:File){const base64=await readWorkbook(file);const result=await api('projects/import',{name:name.trim(),filename:file.name,base64});return result.project}
