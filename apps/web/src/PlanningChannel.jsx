import React,{useEffect,useRef,useState} from 'react';
import {api} from './api.ts';
import {projectEligible} from '../../../packages/contracts/src/project-policy.mjs';
const active=p=>['WAITING_CHAT','CLAIMED','RECEIVED'].includes(p);
export const labels={WAITING_CHAT:'Esperando solicitud en ChatGPT',CLAIMED:'ChatGPT recibió el contexto',RECEIVED:'Validando propuesta',REGISTERED:'Propuesta registrada',CANCELLED:'Solicitud cancelada',EXPIRED:'Solicitud vencida',REJECTED:'Propuesta rechazada'};
export function usePlanningChannel(project,planner){
 const base='projects/'+project.id+'/planning-channel/';
 const eligible=projectEligible(project,planner.config.github);
 const [job,setJob]=useState(null),[ticket,setTicket]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function call(action){
 if(lock.current)return;if(action==='dispatch'&&!window.confirm('¿Compartir la EDT y el inventario de rutas del repositorio seleccionado con ChatGPT mediante el canal MCP? Verifica que no incluyan información confidencial o secretos. Solo planificación.'))return;lock.current=true;setBusy(true);
 try{const r=await api(base+action,{});if(!alive.current)return;setJob(r.job);planner.setState(r.planner);setError('');if(action==='dispatch')setTicket(r.job.ticket);else if(!active(r.job?.phase))setTicket('')}
 catch(e){if(alive.current)setError(e.message)}finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 useEffect(()=>{if(planner.ready&&eligible)call('sync')},[planner.ready,eligible,base]);
 useEffect(()=>{if(!active(job?.phase)||error)return;const id=setTimeout(()=>call('sync'),2000);return()=>clearTimeout(id)},[job,error]);
 return {eligible,job,ticket,error,busy,active:active(job?.phase),call,canStart:eligible&&planner.ready&&!!planner.config.chat&&!!planner.config.pstack&&!planner.state?.plan&&!planner.busy&&!busy&&!active(job?.phase)};
}
export function PlanningNotice({channel:c,chatUrl}){
 if(!c.job&&!c.error)return null;
 const request=c.ticket?'Recupera el contexto con get_project_plan_context_v7 y registra el plan con submit_project_plan_v7. Incluye paths: lista de archivos exactos a modificar o crear por actividad AGENT; [] en otros modos. No incluyas credenciales, configuración de CI ni rutas protegidas. Código temporal: '+c.ticket+'. Solo planificación; no modifiques repositorios. Registra los prerrequisitos entre actividades únicamente en dependencies (IDs de actividades), no en blockers. Usa blockers solo para impedimentos concretos no resueltos que necesitan intervención externa; si no existen, devuelve []. No inventes impedimentos ni elimines aprobaciones humanas reales. Si submit_project_plan_v7 confirma RECEIVED, ejecuta open_project_runner_v7 en este mismo turno para mostrar el panel vacío. No autorices ni inicies desarrollo; la aprobación y Play ocurren en el dashboard.': '';
 return <div className="callout" role="status"><strong>{labels[c.job?.phase]||'Canal de planificación'}</strong>{c.error&&<p role="alert" className="inline-error">{c.error} <button className="secondary" disabled={c.busy} onClick={()=>c.call('sync')}>Consultar estado</button></p>}
 {c.job?.phase==='WAITING_CHAT'&&<><p>Abre el chat asociado e inicia una única solicitud de planificación. Al registrarse la propuesta se solicitará mostrar el Runner en el mismo turno. No es necesario copiar el EDT ni pegar la respuesta.</p>{request&&<div className="actions"><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(request)}catch{window.prompt('Copia la solicitud temporal',request)}}}>Copiar solicitud de inicio</button><a className="secondary" href={chatUrl} target="_blank" rel="noreferrer">Abrir ChatGPT</a></div>}{!request&&<p>El código no se conserva al recargar. Cancela esta solicitud si aún no la enviaste.</p>}</>}
 {c.job?.phase==='CLAIMED'&&<p>Esperando la propuesta estructurada. No se ha iniciado desarrollo.</p>}
 {c.job?.phase==='REGISTERED'&&<p>El plan se ha guardado en el roadmap. Revisa y aprueba el plan. Play prepara el código de sesión; si el Runner ya está visible, úsalo directamente. Si no apareció, solicita open_project_runner_v7.</p>}
 </div>
}
