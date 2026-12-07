import React,{useState} from 'react';
import type {ProjectDetail} from '@agent/contracts';
import type {ProjectPlanner} from '../hooks/useProjectPlanner';
import {multiAgentEnabled} from '../../../config/multi-agent';
import {clientFeatures} from '../../../config/feature-flags';
import {Badge,Icon} from '../../../shared/components';
import {phaseLabel,buildPrompt} from '../domain/plan-view';
import {PlanFeedback} from './PlanFeedback';
export default function Planner({project,planner:p,onRoadmap}:{project:ProjectDetail;planner:ProjectPlanner;onRoadmap:()=>void}){
 const [expanded,setExpanded]=useState(false),[advanced,setAdvanced]=useState(false),[raw,setRaw]=useState('');
 const {state,config,current,busy,ready}=p;
 const c=state?.context,plan=state?.plan;
 const checks:[string,boolean][]=[['EDT importada',project.activities.length>0],['Repositorio vinculado',!!config.github],['Metodología configurada',!!config.pstack]];
 const canPrepare=ready&&!busy&&checks.every(([,ok])=>ok);
 const pending=c&&current&&state?.phase!=='PLAN_REVIEWED';
 async function prepare(){
 if(state&&!window.confirm('¿Reemplazar el contexto y plan anterior?'))return;
 if(await p.act('context',{})){setRaw('');setAdvanced(false)}
 }
 async function submit(){
 let data:unknown;try{data=JSON.parse(raw)}catch{p.setError('La respuesta no contiene JSON válido. Copia únicamente el objeto JSON.');return}
 if(await p.act('proposal',data)){setRaw('');setAdvanced(false);onRoadmap()}
 }
 async function copy(){if(!c)return;try{await navigator.clipboard.writeText(buildPrompt(c));p.setNotice('Solicitud copiada. Revisa que solo contenga datos sintéticos antes de enviarla.')}catch{setAdvanced(true);p.setError('No se pudo copiar. Usa el texto del diagnóstico avanzado.')}}
 const label=state&&!current&&ready?'Plan desactualizado':(state?phaseLabel[state.phase]:undefined)||'Pendiente de generación';
 return <div className="planner-disclosure">
 <button className="planner-toggle" aria-expanded={expanded} aria-controls="project-plan-controls" onClick={()=>setExpanded(v=>!v)}><span className={'stage-chevron '+(expanded?'rotated':'')}><Icon name="chevron"/></span><span><strong>Planificación de ejecución</strong><small>{label}</small></span><Badge tone={current&&state?.phase==='PLAN_REVIEWED'?'good':''}>{plan?plan.activities.length+' actividades':'Sin plan'}</Badge></button>
 {expanded&&<div id="project-plan-controls" className="planner-controls">
 <div className="planner-checklist">{checks.map(([label,ok])=><div key={label}><Icon name={ok?'check':'stop'} size={15}/><span>{label}</span><small>{ok?'Listo':'Pendiente'}</small></div>)}</div>
 {c&&<p className="muted">{c.methodology.principles.length} principios auditados · {c.activities.length} actividades</p>}
 {state&&!current&&ready&&<p className="inline-error">Cambió la configuración local. Genera un contexto nuevo antes de revisar o compartir el plan.</p>}
 <PlanFeedback planner={p}/>
 <button className="primary" disabled={!canPrepare} onClick={prepare}>{busy?'Procesando…':state?'Regenerar contexto':'Preparar plan de ejecución'}</button>
 {!canPrepare&&!busy&&<p className="muted">Completa las integraciones requeridas para preparar el contexto.</p>}
 {(clientFeatures.chatgptWeb||multiAgentEnabled)&&pending&&<div className="planner-manual"><strong>{plan?'Propuesta registrada':'Contexto listo para ChatGPT'}</strong><p>El intercambio todavía es manual. Copia la solicitud, envíala en tu conversación de trabajo y registra la respuesta.</p><div className="actions"><button className="secondary" disabled={busy} onClick={copy}>Copiar solicitud</button>{config.chat?.url&&<a className="secondary" href={config.chat.url} target="_blank" rel="noreferrer">Abrir conversación <Icon name="arrow" size={14}/></a>}<button className="secondary" disabled={busy} onClick={()=>setAdvanced(true)}>Registrar respuesta</button></div></div>}
 {plan&&<button className="secondary" onClick={onRoadmap}>Ver plan en Roadmap <Icon name="arrow" size={14}/></button>}
 {c&&<div className="planner-advanced"><button className="planner-toggle" aria-expanded={advanced} aria-controls="planner-diagnostics" onClick={()=>setAdvanced(v=>!v)}><span className={'stage-chevron '+(advanced?'rotated':'')}><Icon name="chevron" size={15}/></span><span>Diagnóstico avanzado</span></button>{advanced&&<div id="planner-diagnostics" className="planner-diagnostic-body"><p className="muted">Repositorio: {c.repository.name} · {c.repository.sha.slice(0,7)}<br/>Pstack: {c.methodology.commit.slice(0,7)}</p>{(clientFeatures.chatgptWeb||multiAgentEnabled)&&<label className="field">Solicitud técnica<textarea readOnly rows={6} value={buildPrompt(c)}/></label>}<p className="muted break-text">Contexto: {c.contextHash}</p>{(clientFeatures.chatgptWeb||multiAgentEnabled)&&pending&&<label className="field">Respuesta JSON<textarea rows={7} value={raw} onChange={e=>setRaw(e.target.value)} placeholder="Pega el JSON de ChatGPT"/></label>}{(clientFeatures.chatgptWeb||multiAgentEnabled)&&pending&&<button className="primary" disabled={busy||!raw.trim()} onClick={submit}>Validar propuesta</button>}{plan&&<p className="muted break-text">Propuesta: {plan.proposalHash}</p>}</div>}</div>}
 <p className="muted">No se inicia ninguna ejecución. Comparte solo contexto sintético revisado.</p>
 </div>}
 </div>
}
