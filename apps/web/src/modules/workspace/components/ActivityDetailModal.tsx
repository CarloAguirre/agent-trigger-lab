import React,{useState} from 'react';
import type {Activity,PlannedActivity} from '@agent/contracts';
import {Modal,KV,Badge} from '../../../shared/components';
import {modeLabel} from '../../planning/projections';
export type DetailActivity=Pick<Activity,'id'|'wbs'|'title'>&Partial<Pick<Activity,'role'|'team'|'source'|'description'>>&{hours?:number|null;roleHours?:number|null;row?:number|null};
export type DetailPlan=Omit<PlannedActivity,'id'>&{paths?:string[]};
export type DetailDependency=string|Pick<Activity,'wbs'|'title'>&{row?:number|null};
export interface DetailEvidence {branch?:string|null;commit?:string|null;runId?:string|null;conclusion?:string|null;evidence?:string|null;claudeLocal?:import('@agent/contracts').ClaudeLocalEvidence|null}
export interface ActivityDetailProps {activity:DetailActivity;plan?:DetailPlan|null;sequence?:number|null;dependencies?:DetailDependency[];status?:string;evidence?:DetailEvidence|null;onClose:()=>void;workspace?:boolean;executionLog?:React.ReactNode}
const hh=(n:number|null|undefined)=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('es-CL',{maximumFractionDigits:2}):'—';
const text=(v:string|number|null|undefined)=>v===undefined||v===null||v===''?'—':v;
export function ActivityDetailModal({activity:a,plan,sequence,dependencies=[],status,evidence,onClose,workspace=false,executionLog}:ActivityDetailProps){
 const [tab,setTab]=useState<'general'|'technical'|'evidence'|'log'>('general');
 return <Modal title={a.wbs+' · '+a.title} onClose={onClose} eyebrow={workspace?'WORKSPACE DESKTOP':'WORKSPACE LOCAL'}>
  <div className="activity-detail-status"><Badge>{status||'Pendiente'}</Badge><small>{hh(a.hours)} HH</small></div>
  <div className="activity-detail-tabs" role="group" aria-label="Secciones de detalle">
   {([['general','General'],['technical','Técnico'],['evidence','Evidencia'],...(executionLog?[['log','Registro'] as const]:[])] as const).map(([key,label])=><button key={key} type="button" className={tab===key?'primary':'secondary'} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}
  </div>
  {tab==='general'&&<><KV rows={ [['Perfil',text(a.role)],['Equipo',text(a.team)],['HH base',hh(a.hours)],['HH perfil',hh(a.roleHours)],['Origen',a.row?'EDT_Detalle · fila '+a.row:'—'],['Fuente',text(a.source)],['Estado',status||'Pendiente']]}/><div className="callout"><strong>Descripción específica</strong><p>{text(a.description)}</p></div></>}
  {tab==='technical'&&(plan?<><KV rows={ [['Modo',modeLabel[plan.mode]||plan.mode],['Secuencia',sequence],['Objetivo',plan.objective],['Dependencias',dependencies.map(d=>typeof d==='string'?d:d.wbs+' · '+d.title+(d.row?' (fila '+d.row+')':'')).join('; ')||'Ninguna'],['Validación',plan.validation],['Impedimentos',(plan.blockers||[]).join('; ')||'Ninguno identificado']]}/><div className="callout"><strong>Criterios de aceptación</strong><ul>{(plan.acceptance||[]).map((v,i)=><li key={i}>{v}</li>)}</ul></div><div className="callout"><strong>Archivos autorizados</strong>{plan.paths?.length?<ul>{plan.paths.map(p=><li key={p}><code>{p}</code></li>)}</ul>:<p>Sin escritura autorizada.</p>}</div><div className="callout"><strong>Principios Pstack</strong><p>{(plan.principles||[]).join(' · ')||'—'}</p></div></>:<p className="muted">Detalle técnico no disponible para esta actividad.</p>)}
  {tab==='evidence'&&(evidence?<><KV rows={ [['Estado',status||'Pendiente'],['Rama',text(evidence.branch)],['Commit',evidence.commit?<code>{evidence.commit}</code>:'—'],['CI',evidence.claudeLocal?'CI local · '+evidence.claudeLocal.profile:text(evidence.runId)],['Resultado',text(evidence.conclusion)]]}/>{evidence.claudeLocal&&<div className="callout"><strong>Validación local del commit</strong><p>Intentos: {evidence.claudeLocal.attempts} · TDD: {evidence.claudeLocal.tdd}</p><ul>{evidence.claudeLocal.steps.map(step=><li key={step.name}>{step.name} · PASS · {step.durationMs} ms</li>)}</ul></div>}{evidence.evidence&&<div className="callout"><strong>Evidencia de aceptación humana</strong><p>{evidence.evidence}</p></div>}<p className="muted">CI aprobado no sustituye la aceptación funcional humana.</p></>:<p className="muted">Sin evidencia de ejecución registrada.</p>)}
  {tab==='log'&&executionLog}
  <div className="modal-actions"><button className="secondary" onClick={onClose}>Cerrar</button></div>
 </Modal>
}
