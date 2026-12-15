import {api} from '../../../shared/services/http-client';
export interface LocalCdStatus{connected:boolean;repository:string|null;busy:boolean;mode?:'CLAUDE'}
export async function getLocalCdStatus():Promise<LocalCdStatus>{
 const s=await api<LocalCdStatus>('local-cd/status');
 if(!s||typeof s.connected!=='boolean'||typeof s.busy!=='boolean'||!(s.repository===null||typeof s.repository==='string'))throw Error('Estado CD inválido');
 return s;
}
