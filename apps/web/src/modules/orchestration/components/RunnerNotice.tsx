import React from 'react';
import type {RunnerView} from '../hooks/useRunner';
import {runnerLabels} from '../domain/runner-view';
import {HumanResolution} from './HumanResolution';
import {ContextObservation} from './ContextObservation';
export function RunnerNotice({runner:r,chatUrl}:{runner:RunnerView;chatUrl?:string}){
 const s=r.state;
 if(!s&&!r.error)return null;

 return <div className="callout" role="status"><strong>{(s?runnerLabels[s.phase]:undefined)||'Runner piloto'}</strong>{s&&<><p>{s.wbs} · {s.title} · <code>{s.branch}</code></p><div className="actions"><a className="secondary" href={'https://github.com/'+s.repository+'/tree/'+s.branch} target="_blank" rel="noreferrer">Abrir rama de desarrollo</a><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(s.branch)}catch{window.prompt('Rama de desarrollo',s.branch)}}}>Copiar rama</button></div></>}{s?.message&&<p>{s.message}</p>}
 {r.error&&<p className="inline-error" role="alert">{r.error} <button className="secondary" onClick={()=>r.call('status')}>Consultar estado</button></p>}
 <HumanResolution runner={r}/>
 {s?.schema===2&&s.phase==='CI_FAILED'&&<div><p>El commit fallido se conserva. Puedes autorizar una reparación sobre la misma rama y archivos revisados. Máximo dos intentos por actividad.</p><button className="secondary" disabled={r.busy||(s.repairAttempts||[]).filter(x=>x.activityId===s.activityId).length>=2} onClick={()=>{if(window.confirm('¿Autorizar una reparación del CI fallido con el mismo alcance? Se requiere una nueva sesión de ChatGPT.'))r.call('repair')}}>Preparar reparación</button></div>}
 {r.sessionInfo?.reason&&<p>Sesión MCP: {r.sessionInfo.reason}</p>}
 <ContextObservation runner={r}/>
 {s?.schema===2&&r.sessionInfo?.lastSeen&&<p>Última comunicación MCP: {new Date(r.sessionInfo.lastSeen).toLocaleTimeString('es-CL')}.</p>}
 {s?.next&&<p>Siguiente: {s.next.wbs} · {s.next.title}</p>}{!!s?.history?.filter(x=>x.conclusion==='success').length&&<p>{s.history.filter(x=>x.conclusion==='success').length} actividades con CI aprobado.</p>}
 {s?.phase==='NEXT_READY'&&<p>Presiona Play para preparar la solicitud de esta actividad. Activa la sesión en el componente de ChatGPT. Las siguientes solicitudes se prepararán al aprobarse su predecesora.</p>}
 {s?.phase==='WAITING_COMMIT'&&r.session==='ACTIVE'&&<p>Sesión de ChatGPT activa. Esperando desarrollo y CI; no se requiere otra solicitud manual.</p>}
 {s?.phase==='WAITING_COMMIT'&&r.session!=='ACTIVE'&&<p>{s.reconcileOnly?'Reconciliando el commit existente, sin solicitar otra actividad.':r.awaitingActivation?'Esperando autorización de la sesión MCP. Sigue las instrucciones del diálogo.':'Consultando el estado de la sesión MCP.'}</p>}
 {s?.commit&&<p>Commit: <a href={'https://github.com/'+s.repository+'/commit/'+s.commit} target="_blank" rel="noreferrer"><code>{s.commit.slice(0,7)}</code></a> · {s.schema===2?'Alcance revisado':s.contractVerified?'Contratos comprobados':'Pendiente'}</p>}
 {s?.runId&&<p>CI: <a href={'https://github.com/'+s.repository+'/actions/runs/'+s.runId} target="_blank" rel="noreferrer">{s.runId}</a> · {s.conclusion||'En verificación'}</p>}
 </div>
}
