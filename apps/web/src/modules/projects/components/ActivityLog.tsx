import React,{useLayoutEffect,useRef,useState} from 'react';
import {useActivityLog} from '../hooks/useActivityLog';
export function ActivityLog({projectId,activityId}:{projectId:string;activityId:string}){
 const {rows,error,loading}=useActivityLog(projectId,activityId);
 const viewport=useRef<HTMLDivElement>(null);
 const [follow,setFollow]=useState(true);
 useLayoutEffect(()=>{const el=viewport.current;if(follow&&el)el.scrollTop=el.scrollHeight},[rows,follow]);
 return <div className="activity-log"><p className="muted">Registro de acciones observadas · actualización automática · historial guardado en ACC.</p>
 <div className="activity-log-controls"><button type="button" className="secondary" aria-pressed={follow} onClick={()=>setFollow(v=>!v)}>{follow?'Pausar seguimiento':'Ir al último mensaje y seguir'}</button><span className="muted">{follow?'Siguiendo nuevos mensajes':'Seguimiento pausado'}</span></div>
 {error&&<p className="warn">Registro temporalmente no disponible. Se reintentará sin afectar la ejecución.</p>}
 {loading&&!rows.length?<p className="muted">Cargando registro…</p>:!rows.length?<p className="muted">Aún no hay eventos registrados para esta actividad. Las ejecuciones anteriores al logger no tienen historial detallado.</p>:<div ref={viewport} className="activity-log-events" role="log" aria-live="off">{rows.map((event,i)=><React.Fragment key={event.id}>{(i===0||rows[i-1].launchId!==event.launchId)&&<strong className="activity-log-launch">Ejecución {event.launchId.slice(0,8)}</strong>}<div className="activity-log-row"><time dateTime={new Date(event.at).toISOString()}>{new Date(event.at).toLocaleString('es-CL')}</time><span>{event.message}</span></div></React.Fragment>)}</div>}
 <p className="muted">Los documentos y principios previstos no certifican por sí solos su cumplimiento. Consulta Evidencia para los resultados verificados.</p></div>;
}
