import React,{useState} from 'react';
import type {WorkspaceActivityPhase,WorkspaceActivity,WorkspaceView,WorkspaceDetails} from '../types';
import {ActivityDetailModal,type DetailEvidence} from './ActivityDetailModal';
const labels:Record<WorkspaceActivityPhase,string>={WAITING_COMMIT:'En desarrollo',WAITING_CI:'Verificando CI',PREPARING:'Preparando',VERIFIED:'CI aprobado',ACCEPTED:'Aceptado',HUMAN_REQUIRED:'Requiere QA humano',PENDING:'Pendiente',CI_FAILED:'CI fallido',BLOCKED:'Bloqueado',STOPPED:'Detenido',EXPIRED:'Sesión vencida',INTERRUPTED:'Interrumpido'};
export function Roadmap({view,details}:{view:WorkspaceView;details:WorkspaceDetails|null}){
 const [selected,setSelected]=useState<string|null>(null);
 const info=new Map((details?.activities||[]).map(a=>[a.id,a]));
 const current=view.activities.find(a=>a.id===selected),detail=selected===null?undefined:info.get(selected);
 const status=(a:WorkspaceActivity)=>labels[a.phase]||a.phase;
 const evidence:DetailEvidence|null=current&&(current.commit||current.runId||['VERIFIED','ACCEPTED','WAITING_CI','CI_FAILED'].includes(current.phase))?{branch:view.branch,commit:current.commit,runId:current.runId,conclusion:current.phase==='VERIFIED'?'success':current.phase==='ACCEPTED'?'human_accepted':current.phase==='CI_FAILED'?'failure':null}:null;
 return <>{view.activities.map(a=>{
  const d=info.get(a.id);
  return <button type="button" className="task task-button" data-phase={a.phase} key={a.id} onClick={()=>setSelected(a.id)} aria-label={'Ver detalle '+a.wbs+' · '+a.title}>
   <span aria-hidden="true">{['VERIFIED','ACCEPTED'].includes(a.phase)?'✓':a.phase==='HUMAN_REQUIRED'?'◇':['WAITING_COMMIT','WAITING_CI'].includes(a.phase)?'◉':'○'}</span>
   <span><span className="task-title">{a.title}</span><span className="task-meta">{a.wbs+' · '+(d?.role||(a.mode==='AGENT'?'Agente':'Humano / externo'))+(typeof d?.hours==='number'&&Number.isFinite(d.hours)?' · '+d.hours+' HH':'')+(a.commit?' · '+a.commit.slice(0,7):'')}</span></span>
   <span className="task-state">{status(a)} <span aria-hidden="true">›</span></span>
  </button>
 })}{current&&<ActivityDetailModal key={selected} activity={detail||current} plan={detail?.plan} sequence={detail?.sequence} dependencies={(detail?.plan.dependencies||[]).map(id=>info.get(id)||id)} status={status(current)} evidence={evidence} workspace onClose={()=>setSelected(null)}/>}</>
}
