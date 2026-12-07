import {useEffect,useRef,useState} from 'react';
import type {HostProbeStatus,HostProbeLaunch} from '@agent/contracts';
import {issueHostProbe,getHostProbe,cancelHostProbe} from '../services/multi-agent.service';
export function useHostProbe(projectId:string,enabled:boolean){
 const [provider,setProvider]=useState<'chatgpt'|'claude'>('claude'),[launch,setLaunch]=useState<HostProbeLaunch|null>(null),[status,setStatus]=useState<HostProbeStatus|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const generation=useRef(0),lock=useRef(false),polling=useRef(false);
 useEffect(()=>{
  const version=++generation.current;setLaunch(null);setStatus(null);setBusy(false);setError('');
  if(!enabled)return;
  async function poll(){if(lock.current||polling.current)return;polling.current=true;try{const s=await getHostProbe(projectId);if(generation.current===version&&!lock.current){setStatus(s);if(!s||s.phase!=='ISSUED')setLaunch(null)}}catch{if(generation.current===version)setError('Diagnóstico no disponible.')}finally{polling.current=false}}
  void poll();const timer=setInterval(()=>void poll(),2500);return()=>{generation.current++;clearInterval(timer)};
 },[projectId,enabled]);
 async function act(cancel:boolean){
  if(!enabled||lock.current)return;lock.current=true;const version=generation.current;setBusy(true);setError('');
  try{
   if(cancel){await cancelHostProbe(projectId);if(generation.current===version){setLaunch(null);setStatus(null)}}
   else{const p=await issueHostProbe(projectId,provider);if(generation.current===version){setLaunch(p);setStatus({probeId:p.probeId,provider:p.provider,phase:'ISSUED',expiresAt:p.expiresAt,boundAt:null,challengeAt:null,echoAt:null})}}
  }catch{if(generation.current===version)setError('Acción no confirmada. Consulta estado antes de repetir.')}
  finally{lock.current=false;if(generation.current===version)setBusy(false)}
 }
 return {provider,setProvider,launch,status,error,busy,issue:()=>void act(false),cancel:()=>void act(true)};
}
