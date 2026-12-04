import React,{useEffect,useRef,useState} from 'react';
import {api} from './api.ts';
const active=p=>['WAITING_CHAT','CLAIMED','RECEIVED'].includes(p);
export const labels={WAITING_CHAT:'Esperando solicitud en ChatGPT',CLAIMED:'ChatGPT recibió el contexto',RECEIVED:'Validando propuesta',REGISTERED:'Propuesta registrada',CANCELLED:'Solicitud cancelada',EXPIRED:'Solicitud vencida',REJECTED:'Propuesta rechazada'};
export function usePlanningChannel(project,planner){
 const base='projects/'+project.id+'/planning-channel/';
 const eligible=project.source.sha256==='512972de537d397adeed2f771d1a3f77074c1bd0d0c34d9cc3aee5799f220eff'&&project.activities.length===6&&planner.config.github?.repository==='CarloAguirre/agent_test_app'&&planner.config.github?.baseSha==='d81861474057362187ba220e4ee53dde9c40782e'&&planner.config.github?.branch==='main';
 const [job,setJob]=useState(null),[ticket,setTicket]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function call(action){
 if(lock.current)return;lock.current=true;if(action!=='sync')setBusy(true);
 try{const r=await api(base+action,{});if(!alive.current)return;setJob(r.job);planner.setState(r.planner);setError('');if(action==='dispatch')setTicket(r.job.ticket);else if(!active(r.job?.phase))setTicket('')}
 catch(e){if(alive.current)setError(e.message)}finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 useEffect(()=>{if(planner.ready&&eligible)call('sync')},[planner.ready,eligible,base]);
 useEffect(()=>{if(!active(job?.phase)||error)return;const id=setTimeout(()=>call('sync'),2000);return()=>clearTimeout(id)},[job,error]);
 return {eligible,job,ticket,error,busy,active:active(job?.phase),call,canStart:eligible&&planner.ready&&!!planner.config.chat&&!!planner.config.pstack&&!planner.state?.plan&&!planner.busy&&!busy&&!active(job?.phase)};
}
export function PlanningNotice({channel:c,chatUrl}){
 if(!c.job&&!c.error)return null;
 const request=c.ticket?'Recupera la solicitud piloto TaskFlow con get_taskflow_plan_context_v67 usando el código '+c.ticket+'. Planifica exclusivamente con el contexto recuperado, cubre todos los IDs una vez, usa los principios auditados y llama submit_taskflow_plan_v67 con el mismo código y la propuesta {contextHash,activities:[{id,mode,objective,dependencies,acceptance,validation,blockers,principles}]}. Usa EXTERNAL para otros equipos. No modifiques repositorios ni inicies otras solicitudes. Respeta las confirmaciones de herramientas.':'';
 return <div className="callout" role="status"><strong>{labels[c.job?.phase]||'Canal de planificación'}</strong>{c.error&&<p role="alert" className="inline-error">{c.error} <button className="secondary" disabled={c.busy} onClick={()=>c.call('sync')}>Consultar estado</button></p>}
 {c.job?.phase==='WAITING_CHAT'&&<><p>Abre el chat asociado e inicia una única solicitud piloto. No es necesario copiar el EDT ni pegar la respuesta.</p>{request&&<div className="actions"><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(request)}catch{window.prompt('Copia la solicitud temporal',request)}}}>Copiar solicitud temporal</button><a className="secondary" href={chatUrl} target="_blank" rel="noreferrer">Abrir ChatGPT</a></div>}{!request&&<p>El código no se conserva al recargar. Cancela esta solicitud si aún no la enviaste.</p>}</>}
 {c.job?.phase==='CLAIMED'&&<p>Esperando la propuesta estructurada. No se ha iniciado desarrollo.</p>}
 {c.job?.phase==='REGISTERED'&&<p>El plan se ha guardado en el roadmap. La ejecución de código no está habilitada.</p>}
 </div>
}
