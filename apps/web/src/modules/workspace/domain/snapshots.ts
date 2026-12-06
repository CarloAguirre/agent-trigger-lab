import type {WorkspaceView,WorkspaceDetails} from '../types';
export function createWorkspaceSnapshots(){
 let snapshot:WorkspaceDetails|null=null,scope:string|null=null;
 return {update(view:WorkspaceView,details?:WorkspaceDetails|null){
  const key=view.projectId+':'+view.proposalHash+':'+view.repository;
  if(scope!==key){snapshot=null;scope=key}
  if(details?.schema===1&&details.projectId===view.projectId&&details.proposalHash===view.proposalHash&&details.repository===view.repository&&Array.isArray(details.activities))snapshot=details;
  return {key,snapshot};
 }};
}
