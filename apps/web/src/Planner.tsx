import React,{useEffect,useRef,useState} from 'react';
import {api,submitPlannerProposal} from './api';
import type {ProjectDetail,PlannerState,Integrations,PlanReview} from '@agent/contracts';
type PlannerAction=['context',Record<string,never>]|['proposal',unknown]|['approve',PlanReview];
const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error);
import {clientFeatures} from './feature-flags';
import {Panel,Badge,Empty,Icon,Metric} from './components';
import {phaseLabel,modeLabel,isCurrentPlan,planRows,planCounts,plannedStatus,buildPrompt} from './plan-view';

export function useProjectPlanner(project:ProjectDetail){
 const base=`projects/${project.id}` as const;
 const [state,setState]=useState<PlannerState|null>(null),[config,setConfig]=useState<Integrations>({}),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false);
 useEffect(()=>{let alive=true;Promise.all([api(`${base}/planner`),api(`${base}/integrations`)]).then(([p,c])=>{if(alive){setState(p.planner);setConfig(c);setReady(true)}}).catch(e=>{if(alive)setError(errorMessage(e))});return()=>{alive=false}},[base]);
 async function act(...[action,data]:PlannerAction):Promise<boolean>{
 if(lock.current)return false;lock.current=true;setBusy(true);setError('');setNotice('');
 try{const r=action==='proposal'?await submitPlannerProposal(`${base}/planner/proposal`,data):action==='approve'?await api(`${base}/planner/approve`,data):await api(`${base}/planner/context`,data);setState(r.planner);if(!r.planner)throw Error('No se recibió el estado del plan');setNotice(phaseLabel[r.planner.phase]||'Plan guardado');return true}catch(e){setError(errorMessage(e));return false}finally{lock.current=false;setBusy(false)}
 }
 return {state,setState,config,setConfig,ready,busy,error,setError,notice,setNotice,act,current:isCurrentPlan(state,project,config)};
}
export type ProjectPlanner=ReturnType<typeof useProjectPlanner>;
function PlanFeedback({planner:p}:{planner:ProjectPlanner}){
 return <>{p.error&&<p role="alert" className="inline-error">{p.error}</p>}{p.notice&&<p role="status" className="planner-feedback">{p.notice}</p>}</>
}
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
 {clientFeatures.chatgptWeb&&pending&&<div className="planner-manual"><strong>{plan?'Propuesta registrada':'Contexto listo para ChatGPT'}</strong><p>El intercambio todavía es manual. Copia la solicitud, envíala en tu conversación de trabajo y registra la respuesta.</p><div className="actions"><button className="secondary" disabled={busy} onClick={copy}>Copiar solicitud</button>{config.chat?.url&&<a className="secondary" href={config.chat.url} target="_blank" rel="noreferrer">Abrir conversación <Icon name="arrow" size={14}/></a>}<button className="secondary" disabled={busy} onClick={()=>setAdvanced(true)}>Registrar respuesta</button></div></div>}
 {plan&&<button className="secondary" onClick={onRoadmap}>Ver plan en Roadmap <Icon name="arrow" size={14}/></button>}
 {c&&<div className="planner-advanced"><button className="planner-toggle" aria-expanded={advanced} aria-controls="planner-diagnostics" onClick={()=>setAdvanced(v=>!v)}><span className={'stage-chevron '+(advanced?'rotated':'')}><Icon name="chevron" size={15}/></span><span>Diagnóstico avanzado</span></button>{advanced&&<div id="planner-diagnostics" className="planner-diagnostic-body"><p className="muted">Repositorio: {c.repository.name} · {c.repository.sha.slice(0,7)}<br/>Pstack: {c.methodology.commit.slice(0,7)}</p>{clientFeatures.chatgptWeb&&<label className="field">Solicitud técnica<textarea readOnly rows={6} value={buildPrompt(c)}/></label>}<p className="muted break-text">Contexto: {c.contextHash}</p>{clientFeatures.chatgptWeb&&pending&&<label className="field">Respuesta JSON<textarea rows={7} value={raw} onChange={e=>setRaw(e.target.value)} placeholder="Pega el JSON de ChatGPT"/></label>}{clientFeatures.chatgptWeb&&pending&&<button className="primary" disabled={busy||!raw.trim()} onClick={submit}>Validar propuesta</button>}{plan&&<p className="muted break-text">Propuesta: {plan.proposalHash}</p>}</div>}</div>}
 <p className="muted">No se inicia ninguna ejecución. Comparte solo contexto sintético revisado.</p>
 </div>}
 </div>
}
export function ExecutionRoadmap({planner:p,onIntegrations}:{planner:ProjectPlanner;onIntegrations:()=>void}){
 const {state,current,ready,busy}=p;
 const rows=planRows(state),counts=planCounts(rows),reviewedPlan=state?.plan;
 if(!ready)return <Panel title="Plan de ejecución"><div className="panel-body"><PlanFeedback planner={p}/>{!p.error&&<p className="muted">Cargando planificación…</p>}</div></Panel>;
 if(!state||!reviewedPlan)return <Panel title="Plan de ejecución"><Empty title={state?'Contexto preparado, falta la propuesta':'Aún no hay un plan de ejecución'}>Prepara y registra el plan en Integraciones · Pstack.<div className="actions"><button className="secondary" onClick={onIntegrations}>Ir a Pstack <Icon name="arrow" size={14}/></button></div></Empty></Panel>;
 return <><div className="execution-metrics"><Metric label="Delegables al agente" value={counts.agent} caption="Clasificación propuesta"/><Metric label="Mixtas / humanas" value={counts.mixed+counts.human} caption={counts.mixed+' mixtas · '+counts.human+' humanas'}/><Metric label="Otros equipos" value={counts.external} caption="Fuera de ejecución"/><Metric label="Progreso" value={'0 / '+rows.length} caption="Runner aún no disponible"/></div>
 <Panel title="Secuencia de ejecución" extra={<Badge tone={current&&state.phase==='PLAN_REVIEWED'?'good':''}>{current?phaseLabel[state.phase]:'Plan desactualizado'}</Badge>}><div className="panel-body"><p className="muted">Orden por dependencias. Despliega las actividades para revisar objetivos, criterios y validaciones. No se ha ejecutado ninguna actividad.</p><PlanFeedback planner={p}/>{!current&&<p className="inline-error">La configuración local cambió. Regenera el plan desde Pstack.</p>}</div>
 {rows.map(a=><details className="execution-row" key={a.id}><summary><span className="execution-number">{a.sequence}</span><span className="execution-title"><strong>{a.source?.title||a.id}</strong><small>{a.source?.wbs} · {a.source?.stage} · {a.source?.role}</small></span><span className="execution-badges"><Badge>{modeLabel[a.mode]}</Badge><small>{plannedStatus(a,state.phase,current)}</small></span><span className="stage-chevron"><Icon name="chevron" size={15}/></span></summary><div className="execution-detail"><div><h4>Objetivo técnico</h4><p>{a.objective}</p></div><div><h4>Dependencias</h4>{a.predecessors.length?<ul>{a.predecessors.map((d,i)=><li key={a.dependencies[i]}>{d?.wbs} · {d?.title} (fila {d?.row})</li>)}</ul>:<p>Ninguna declarada</p>}</div><div><h4>Criterios de aceptación</h4><ul>{a.acceptance.map((v,i)=><li key={i}>{v}</li>)}</ul></div><div><h4>Validación</h4><p>{a.validation}</p></div><div><h4>Impedimentos previstos</h4>{a.blockers.length?<ul>{a.blockers.map((v,i)=><li key={i}>{v}</li>)}</ul>:<p>Ninguno identificado</p>}</div><div><h4>Principios Pstack</h4><p>{a.principles.join(' · ')}</p></div></div></details>)}
 <div className="panel-body execution-footer">{current&&state.phase==='AWAITING_REVIEW'?<><p className="muted">Confirma solo después de revisar todas las actividades. Esto no autoriza la ejecución.</p><button className="primary" disabled={busy} onClick={()=>{if(window.confirm('¿Revisaste objetivos, dependencias y criterios de todas las actividades? Esto no inicia ejecución.'))p.act('approve',{proposalHash:reviewedPlan.proposalHash})}}>Confirmar revisión del plan</button></>:<button className="secondary" onClick={onIntegrations}>Gestionar planificación en Pstack</button>}</div></Panel></>
}
