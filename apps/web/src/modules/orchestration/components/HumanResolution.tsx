import React,{useEffect,useState} from 'react';
import type {RunnerView} from '../hooks/useRunner';
import type {RunnerViewState} from '../domain/runner-view';
export function HumanResolution({runner:r}:{runner:RunnerView}){
 const s=r.state;
 const [evidence,setEvidence]=useState('');
 const [selected,setSelected]=useState<string[]>([]);
 useEffect(()=>setSelected([]),[s?.projectId,s?.proposalHash,s?.dependencyReview?.reviewedAt]);
 const candidates=s?.reviewCandidates||[];
 const key=(c:NonNullable<RunnerViewState['reviewCandidates']>[number])=>c.activityId+':'+c.index;
 const chosen=candidates.filter(c=>selected.includes(key(c)));
 const next=s?.next;
 return <>
 {s?.phase==='HUMAN_REQUIRED'&&candidates.length>0&&<details open><summary>Revisar condiciones del plan (todas las actividades pendientes)</summary><p>Marca solo los textos que duplican las dependencias técnicas indicadas y no requieren credenciales, decisión ni aprobación externa. Las condiciones no marcadas seguirán bloqueando. Las marcadas exigirán CI aprobado de todas sus dependencias. No se cambia el plan original.</p>{candidates.map(c=><div key={key(c)} style={{padding:'8px 0'}}><label style={{display:'flex',gap:'8px',alignItems:'flex-start'}}><input type="checkbox" checked={selected.includes(key(c))} disabled={r.busy} onChange={e=>setSelected(old=>e.target.checked?[...old,key(c)]:old.filter(k=>k!==key(c)))}/><span><strong>{c.wbs} · {c.title}</strong><br/>{c.text}<br/><small>Depende de: {c.dependencyLabels.join(' / ')}</small></span></label></div>)}<button className="secondary" disabled={!chosen.length||r.busy} onClick={()=>{if(window.confirm('Confirmo que las condiciones seleccionadas son solo prerrequisitos técnicos y no requieren aprobación humana adicional. Las demás condiciones se mantienen.'))r.call('review-dependencies',{proposalHash:s.proposalHash,selections:chosen.map(({activityId,index,text})=>({activityId,index,text}))})}}>Guardar clasificación ({chosen.length})</button></details>}
 {s?.canResumeDependency&&<p>La dependencia técnica ya tiene evidencia CI. Presiona Play para verificar la rama y reanudar; no se repetirá la actividad aprobada.</p>}
 {s?.resolvedBlockers?.map(x=><p key={x.text}>Dependencia satisfecha: {x.text} · CI <a href={'https://github.com/'+s.repository+'/actions/runs/'+x.runId} target="_blank" rel="noreferrer">{x.runId}</a></p>)}
 {s?.schema===2&&s.phase==='HUMAN_REQUIRED'&&next&&<div><p>Registra cómo se resolvió el impedimento o se aceptó la actividad humana. No se registra como CI aprobado.</p><textarea aria-label="Evidencia de intervención" value={evidence} onChange={e=>setEvidence(e.target.value)} maxLength={2000}/><button className="secondary" disabled={!evidence.trim()||r.busy} onClick={()=>{if(window.confirm('Confirmo que la intervención indicada ha sido resuelta y la evidencia es correcta.'))r.call('resolve-human',{proposalHash:s.proposalHash,activityId:next.id,evidence})}}>Registrar resolución</button></div>}
 </>;
}
