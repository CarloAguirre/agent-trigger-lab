import {api} from '../../../shared/services/http-client';
export type VisualImageKind='reference'|'actual'|'diff';
export async function loadVisualImage(projectId:string,artifact:string,scenario:string,width:number,kind:VisualImageKind){
 const {png}=await api<{png:string}>('projects/'+projectId+'/runner/visual/'+artifact+'/'+scenario+'/'+width+'/'+kind);
 const data=atob(png),bytes=new Uint8Array(data.length);
 for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i);
 return new Blob([bytes],{type:'image/png'});
}
