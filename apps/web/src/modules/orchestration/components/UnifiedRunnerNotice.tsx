import React from 'react';
import type {RunnerView} from '../hooks/useRunner';
import {readObservation,executionLabel} from '../domain/runner-view';

// A durable runner projection is not evidence of a running model turn.
// Separate authorization, delivery, remote commit and CI explicitly.
export function UnifiedRunnerNotice({runner:r}:{runner:RunnerView}){
 const s=r.state;
 if(!s&&!r.error)return null;
 const liveObservation=readObservation(r.sessionInfo?.contextObservation);
 const observation=liveObservation??readObservation(s?.contextObservation);
 return <div className="callout" role="status">
  <strong>{s?executionLabel(s):'Estado de ejecución no disponible'}</strong>
  {s&&<><p>{s.wbs||s.next?.wbs||'Proyecto'} · {s.title||s.next?.title||'Ejecución'} · <code>{s.branch}</code></p>
   {s.message&&<p>{s.message}</p>}
   <p>Sesión MCP: {r.session}{r.sessionInfo?.reason?' · '+r.sessionInfo.reason:''}</p>
   {observation&&<p>{liveObservation?'Sesión consultada':'Última sesión registrada'}: {observation.requests} solicitudes emitidas, {observation.claimed} contextos recuperados. Recuperar contexto no confirma cambios de código.</p>}
   {s.phase==='WAITING_COMMIT'&&<p>{s.reconcileOnly?'Verificando commit existente, sin emitir otro trabajo.':observation&&liveObservation&&observation.claimed>0?(s.claudeLocalRequired?'Contexto entregado a Claude Code. Esperando commit verificable.':'Contexto entregado a ChatGPT. Esperando un commit verificable.'):'Esperando entrega de actividad y commit. No se ha confirmado desarrollo.'}</p>}
   {s.phase==='INTERRUPTED'&&<p>La sesión anterior no se recupera. Reanudar prepara una nueva autorización conservando el plan y la rama. Antes de hacerlo, comprueba que no haya un turno anterior todavía en curso.</p>}
   {s.commit&&<p>Commit observado: <a href={'https://github.com/'+s.repository+'/commit/'+s.commit} target="_blank" rel="noreferrer"><code>{s.commit.slice(0,7)}</code></a></p>}
   {s.runId&&<p>CI: <a href={'https://github.com/'+s.repository+'/actions/runs/'+s.runId} target="_blank" rel="noreferrer">{s.runId}</a> · {s.conclusion||'En verificación'}</p>}
   {s.localCd===null&&s.conclusion==='success'&&s.phase==='WAITING_CI'&&<p>CD local: esperando sincronización y pruebas de VS Code.</p>}
   {s.localCd&&<><p>CD local: {s.localCd.status==='PASS'?'Aprobado':'Fallido'} · SHA <code>{s.localCd.commit.slice(0,7)}</code></p><ul>{s.localCd.steps.map(step=><li key={step.name}>{step.name}: {step.exitCode===0?'PASS':'FAIL'} · {step.durationMs} ms</li>)}</ul></>}
   {s.claudeLocal&&<><p>CI local Claude: aprobado · SHA <code>{s.claudeLocal.commit.slice(0,7)}</code> · Intentos: {s.claudeLocal.attempts} · TDD: {s.claudeLocal.tdd}</p><ul>{s.claudeLocal.steps.map(step=><li key={step.name}>{step.name}: PASS · {step.durationMs} ms</li>)}</ul></>}
   {s.integrationPr&&<p>PR borrador: <a href={'https://github.com/'+s.repository+'/pull/'+s.integrationPr.number} target="_blank" rel="noreferrer">#{s.integrationPr.number}</a> · Sin merge automático.</p>}
   {s.history?.some(h=>h.localCd)&&<p>Actividades con CD local aprobado: {s.history.filter(h=>h.localCd?.status==='PASS').length}.</p>}
   <p>Actividades con {s.claudeLocalRequired?'CI local':'CI'} aprobado: {s.history?.filter(h=>h.conclusion==='success').length??0}.</p>
  </>}
  {r.error&&<p className="inline-error" role="alert">No se confirmó la lectura actual del runner. Se muestra la última evidencia disponible.</p>}
 </div>;
}
