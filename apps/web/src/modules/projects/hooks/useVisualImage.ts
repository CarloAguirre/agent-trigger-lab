import {useEffect,useState} from 'react';
import {loadVisualImage,type VisualImageKind} from '../services/visual-evidence.service';
export type {VisualImageKind} from '../services/visual-evidence.service';
export function useVisualImage(projectId:string,artifact:string,scenario:string,width:number,kind:VisualImageKind,enabled:boolean){
 const [url,setUrl]=useState<string|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
  let disposed=false,objectUrl:string|undefined;
  setUrl(null);setError(false);
  if(enabled)void loadVisualImage(projectId,artifact,scenario,width,kind).then(blob=>{
   if(!disposed){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)}
  }).catch(()=>{if(!disposed)setError(true)});
  return ()=>{disposed=true;if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[projectId,artifact,scenario,width,kind,enabled]);
 return {url,error};
}
