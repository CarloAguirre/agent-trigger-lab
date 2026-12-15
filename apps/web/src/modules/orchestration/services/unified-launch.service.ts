import {validUnifiedStatus,type UnifiedLaunchRequest,type UnifiedLaunchResponse,type UnifiedLaunchStatusResponse} from '@agent/contracts';
import {api} from '../../../shared/services/http-client';
const path=(id:string)=>'projects/'+id+'/unified-launch';
export async function issueUnifiedLaunch(id:string,selection:UnifiedLaunchRequest={}):Promise<UnifiedLaunchResponse>{
 const r=await api<UnifiedLaunchResponse>(path(id),selection);
 if(!validUnifiedStatus(r.status)||r.status.projectId!==id||r.status.phase!=='WAITING_LINK'||typeof r.prompt!=='string'||r.prompt.length>5000)throw Error('Respuesta de inicio inválida');
 return r;
}
export async function getUnifiedLaunch(id:string):Promise<UnifiedLaunchStatusResponse>{
 const r=await api<UnifiedLaunchStatusResponse>(path(id));
 if(r.status!==null&&(!validUnifiedStatus(r.status)||r.status.projectId!==id))throw Error('Estado de sesión inválido');
 return r;
}
export async function stopUnifiedLaunch(id:string,launchId:string):Promise<void>{
 const r=await api<UnifiedLaunchStatusResponse>(path(id)+'/'+launchId+'/stop',{});
 if(!validUnifiedStatus(r.status)||r.status.projectId!==id||r.status.launchId!==launchId||!['STOPPED','EXPIRED'].includes(r.status.phase))throw Error('Revocación no confirmada');
}
