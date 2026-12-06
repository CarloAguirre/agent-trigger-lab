import React from 'react';
import type {PlanningJob} from '@agent/contracts';
import type {PlanningChannel} from '../hooks/usePlanningChannel';
export const labels:Record<PlanningJob['phase'],string>={WAITING_CHAT:'Esperando solicitud en ChatGPT',CLAIMED:'ChatGPT recibió el contexto',RECEIVED:'Validando propuesta',REGISTERED:'Propuesta registrada',CANCELLED:'Solicitud cancelada',EXPIRED:'Solicitud vencida',REJECTED:'Propuesta rechazada'};
export function PlanningNotice({channel:c,chatUrl}:{channel:PlanningChannel;chatUrl?:string}){
 if(!c.job&&!c.error)return null;

 return <div className="callout" role="status"><strong>{(c.job?labels[c.job.phase]:undefined)||'Canal de planificación'}</strong>{c.error&&<p role="alert" className="inline-error">{c.error} <button className="secondary" disabled={c.busy} onClick={()=>c.call('sync')}>Consultar estado</button></p>}
 {c.job?.phase==='WAITING_CHAT'&&<p>Esperando que ChatGPT reciba la solicitud de planificación. Sigue las instrucciones del diálogo.</p>}
 {c.job?.phase==='CLAIMED'&&<p>Esperando la propuesta estructurada. No se ha iniciado desarrollo.</p>}
 {c.job?.phase==='REGISTERED'&&<p>El plan se ha guardado en el roadmap. Revisa y aprueba el plan. Play prepara el código de sesión; introdúcelo en el Conversation Panel de tu chat de trabajo. No necesitas asociar una URL.</p>}
 </div>
}
