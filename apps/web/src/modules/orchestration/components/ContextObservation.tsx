import React from 'react';
import {buildHandoff} from '@agent/contracts/context-observation';
import {readObservation} from '../domain/runner-view';
import type {RunnerView} from '../hooks/useRunner';
export function ContextObservation({runner:r}:{runner:RunnerView}){
 const s=r.state;
 const observation=readObservation(r.sessionInfo?.contextObservation||s?.contextObservation);
 const handoff=buildHandoff(s);
 return <>
 {s?.schema===2&&observation&&<details open={observation.warning||undefined}><summary>Contexto observable de la última sesión{observation.warning?' · revisar handoff':''}</summary><p>{observation.estimatedTokens.toLocaleString('es-CL')} tokens estimados de contexto MCP de actividad · {observation.claimed} actividades recuperadas de {observation.requests} solicitudes emitidas.</p><p>{observation.bytes.toLocaleString('es-CL')} bytes JSON; umbral orientativo: {observation.warningThreshold.toLocaleString('es-CL')} tokens. Estimación bytes/4, no incluye conversación, razonamiento, GitHub, planificación ni presupuesto restante. No detiene la ejecución.</p>{observation.warning&&<p role="alert">Considera cerrar esta sesión en un punto seguro y preparar un handoff.</p>}</details>}
 {handoff&&<div className="actions"><button className="secondary" onClick={async()=>{const checkpoint=JSON.stringify(handoff,null,2);try{await navigator.clipboard.writeText(checkpoint)}catch{window.prompt('Copia el checkpoint informativo',checkpoint)}}}>Copiar checkpoint / handoff</button></div>}
 </>;
}
