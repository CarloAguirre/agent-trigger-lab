import {useEffect,useRef,useState} from 'react';
import type {UnifiedLaunchStatus,UnifiedLaunchRequest} from '@agent/contracts';
import {getUnifiedLaunch,issueUnifiedLaunch,stopUnifiedLaunch} from '../services/unified-launch.service';
export function useUnifiedLaunch(projectId:string){
 const [status,setStatus]=useState<UnifiedLaunchStatus|null>(null),[prompt,setPrompt]=useState(''),[busy,setBusy]=useState(false),[stopping,setStopping]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState('');
 const alive=useRef(false),lock=useRef(false);
 function failed(){if(alive.current){setReady(false);setError('No se confirmó el estado de v8.1. Consulta nuevamente antes de continuar.')}}
 async function refresh(){
  if(lock.current)return;lock.current=true;
  try{const result=await getUnifiedLaunch(projectId);if(!alive.current)return;setStatus(result.status);if(result.status?.phase!=='WAITING_LINK')setPrompt('');setReady(true);setError('')}
  catch{failed()}finally{lock.current=false}
 }
 useEffect(()=>{alive.current=true;void refresh();const timer=setInterval(()=>{void refresh()},3000);return()=>{alive.current=false;clearInterval(timer)}},[projectId]);
 async function issue(selection?:UnifiedLaunchRequest){
  if(lock.current||!ready||status)return false;
  lock.current=true;setBusy(true);setError('');
  try{const r=await issueUnifiedLaunch(projectId,selection);if(!alive.current)return false;setStatus(r.status);setPrompt(r.prompt);return true}
  catch{failed();return false}finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 async function stop(){
  if(lock.current||!status)return false;lock.current=true;setBusy(true);setStopping(true);
  try{await stopUnifiedLaunch(projectId,status.launchId);if(!alive.current)return false;setStatus(null);setPrompt('');setReady(true);setError('');return true}
  catch{failed();return false}finally{lock.current=false;if(alive.current){setBusy(false);setStopping(false)}}
 }
 return {status,prompt,busy,stopping,ready,error,issue,stop,refresh};
}
