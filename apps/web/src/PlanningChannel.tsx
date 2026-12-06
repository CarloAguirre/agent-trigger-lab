import React,{useEffect,useRef,useState} from 'react';
import {api} from './api';
import {projectEligible,type ProjectDetail,type PlanningJob} from '@agent/contracts';
import type {ProjectPlanner} from './Planner';
type ChannelAction='dispatch'|'sync'|'cancel';
const active=(p:PlanningJob['phase']|undefined)=>p==='WAITING_CHAT'||p==='CLAIMED'||p==='RECEIVED';
export const labels:Record<PlanningJob['phase'],string>={WAITING_CHAT:'Esperando solicitud en ChatGPT',CLAIMED:'ChatGPT recibió el contexto',RECEIVED:'Validando propuesta',REGISTERED:'Propuesta registrada',CANCELLED:'Solicitud cancelada',EXPIRED:'Solicitud vencida',REJECTED:'Propuesta rechazada'};
export function usePlanningChannel(project:ProjectDetail,planner:ProjectPlanner){
 const base=`projects/${project.id}/planning-channel` as const;
 const eligible=projectEligible(project,planner.config.github);
 const [job,setJob]=useState<PlanningJob|null>(null),[ticket,setTicket]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[launching,setLaunching]=useState(false);
 const lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function call(action:ChannelAction){
 if(lock.current)return;if(action==='dispatch'&&!window.confirm('¿Compartir la EDT y el inventario de rutas del repositorio seleccionado con ChatGPT mediante el canal MCP? Verifica que no incluyan información confidencial o secretos. Solo planificación.'))return;lock.current=true;setBusy(true);if(action==='dispatch')setLaunching(true);
 try{const r=await api(`${base}/${action}`,{});if(!alive.current)return;setJob(r.job);planner.setState(r.planner);setError('');if(action==='dispatch')setTicket(r.job?.ticket||'');else if(r.job?.phase!=='WAITING_CHAT')setTicket('')}
 catch(e){if(alive.current)setError(e instanceof Error?e.message:String(e))}finally{lock.current=false;if(alive.current){setBusy(false);setLaunching(false)}}
 }
 useEffect(()=>{if(planner.ready&&eligible)call('sync')},[planner.ready,eligible,base]);
 useEffect(()=>{if(!active(job?.phase)||error)return;const id=setTimeout(()=>call('sync'),2000);return()=>clearTimeout(id)},[job,error]);
 return {eligible,job,ticket,error,busy,launching,active:active(job?.phase),call,canStart:eligible&&planner.ready&&!!planner.config.pstack&&!planner.state?.plan&&!planner.busy&&!busy&&!active(job?.phase)};
}
export type PlanningChannel=ReturnType<typeof usePlanningChannel>;
export function PlanningNotice({channel:c,chatUrl}:{channel:PlanningChannel;chatUrl?:string}){
 if(!c.job&&!c.error)return null;

 return <div className="callout" role="status"><strong>{(c.job?labels[c.job.phase]:undefined)||'Canal de planificación'}</strong>{c.error&&<p role="alert" className="inline-error">{c.error} <button className="secondary" disabled={c.busy} onClick={()=>c.call('sync')}>Consultar estado</button></p>}
 {c.job?.phase==='WAITING_CHAT'&&<p>Esperando que ChatGPT reciba la solicitud de planificación. Sigue las instrucciones del diálogo.</p>}
 {c.job?.phase==='CLAIMED'&&<p>Esperando la propuesta estructurada. No se ha iniciado desarrollo.</p>}
 {c.job?.phase==='REGISTERED'&&<p>El plan se ha guardado en el roadmap. Revisa y aprueba el plan. Play prepara el código de sesión; introdúcelo en el Conversation Panel de tu chat de trabajo. No necesitas asociar una URL.</p>}
 </div>
}
