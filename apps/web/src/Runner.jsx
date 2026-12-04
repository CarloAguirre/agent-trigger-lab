import React,{useEffect,useRef,useState} from 'react';
import {api} from './api.ts';
export const runnerLabels={NEXT_READY:'Siguiente actividad preparada',HUMAN_REQUIRED:'Requiere intervención humana',PROJECT_COMPLETED:'Proyecto completado',PREPARING:'Preparando rama',WAITING_COMMIT:'Esperando desarrollo en ChatGPT',WAITING_CI:'Verificando GitHub Actions',COMPLETED:'Actividad completada',CI_FAILED:'CI no aprobado',BLOCKED:'Ejecución bloqueada',STOPPED:'Detenida',EXPIRED:'Tiempo límite alcanzado',INTERRUPTED:'Seguimiento interrumpido'};
const active=s=>['PREPARING','WAITING_COMMIT','WAITING_CI'].includes(s?.phase);
export function useRunner(project,planner,eligible){
 const base='projects/'+project.id+'/runner';
 const [state,setState]=useState(null),[ticket,setTicket]=useState(''),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const alive=useRef(true),lock=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function call(action){
 if(lock.current)return;lock.current=true;if(action!=='status')setBusy(true);
 try{const result=action==='status'?await api(base):await api(base+'/'+action,{});if(!alive.current)return;setState(result.runner);setReady(true);setError('');setTicket(result.runner?.phase==='WAITING_COMMIT'?(result.ticket||''):'')}
 catch(e){if(alive.current){setError(e.message);setReady(false)}}finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 useEffect(()=>{if(eligible&&planner.ready)call('status')},[eligible,planner.ready,base]);
 useEffect(()=>{if(!(active(state)||state?.phase==='NEXT_READY')||error)return;const t=setTimeout(()=>call('status'),2000);return()=>clearTimeout(t)},[state,error]);
 function start(){if(state?.phase==='NEXT_READY'){call('start');return}if(window.confirm('¿Autorizar el piloto TaskFlow en una rama aislada? Cada turno de ChatGPT deberá iniciarse explícitamente. No se modifica main.'))call('start')}
 return {state,ticket,ready,busy,error,call,start,active:active(state)||state?.phase==='NEXT_READY',canStart:eligible&&ready&&planner.current&&!!planner.state?.plan&&!!planner.config.github?.permissions?.push&&(!state||state.phase==='NEXT_READY')&&!busy&&!planner.busy};
}
export function RunnerNotice({runner:r,chatUrl}){
 const s=r.state;
 if(!s&&!r.error)return null;
 const prompt=r.ticket?'Ejecuta exclusivamente la actividad piloto '+s.wbs+' de TaskFlow. Usa get_taskflow_activity_v68 con el código temporal '+r.ticket+' para recuperar su contexto. Autorizo un único commit directo sobre el SHA base y rama aislada indicados, exclusivamente en las rutas autorizadas de CarloAguirre/agent_test_app. Respeta confirmaciones GitHub; no modifiques pruebas existentes, main o CI, no despliegues ni inicies otra tarea. Devuelve el SHA o informa el impedimento.':'';
 return <div className="callout" role="status"><strong>{runnerLabels[s?.phase]||'Runner piloto'}</strong>{s&&<p>{s.wbs} · {s.title} · <code>{s.branch}</code></p>}{s?.message&&<p>{s.message}</p>}
 {r.error&&<p className="inline-error" role="alert">{r.error} <button className="secondary" onClick={()=>r.call('status')}>Consultar estado</button></p>}
 {s?.next&&<p>Siguiente: {s.next.wbs} · {s.next.title}</p>}{s?.history?.length>0&&<p>{s.history.length} actividades con CI aprobado.</p>}
 {s?.phase==='NEXT_READY'&&<p>Presiona Play para preparar la solicitud de esta actividad. El turno de ChatGPT debe iniciarse explícitamente. Las siguientes solicitudes se prepararán al aprobarse su predecesora.</p>}
 {s?.phase==='WAITING_COMMIT'&&<><p>Inicia la actividad en el chat asociado. El backend observará el commit y el CI sin que tengas que registrar resultados.</p>{prompt?<div className="actions"><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(prompt)}catch{window.prompt('Copia la solicitud',prompt)}}}>Copiar solicitud de desarrollo</button><a className="secondary" href={chatUrl} target="_blank" rel="noreferrer">Abrir ChatGPT</a></div>:<p>Solicitud temporal no disponible. Consulta el estado; no reintentes una publicación ambigua.</p>}</>}
 {s?.commit&&<p>Commit: <a href={'https://github.com/CarloAguirre/agent_test_app/commit/'+s.commit} target="_blank" rel="noreferrer"><code>{s.commit.slice(0,7)}</code></a> · {s.contractVerified?'Contratos comprobados':'Pendiente'}</p>}
 {s?.runId&&<p>CI: <a href={'https://github.com/CarloAguirre/agent_test_app/actions/runs/'+s.runId} target="_blank" rel="noreferrer">{s.runId}</a> · {s.conclusion||'En verificación'}</p>}
 </div>
}
export function activityExecution(activity,planning,state){
 if(state?.history?.some(x=>x.activityId===activity.id))return {...planning,status:'CI aprobado'};
 if(state?.next?.id===activity.id)return {...planning,status:runnerLabels[state.phase]||planning.status};
 if(state?.activityId!==activity.id)return planning;
 return {...planning,status:runnerLabels[state.phase]||planning.status};
}
