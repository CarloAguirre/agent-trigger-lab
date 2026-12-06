import React,{useEffect,useRef,useState} from 'react';
import {api} from './api';
import {nextActivation} from './launch-view';
import {buildHandoff} from '@agent/contracts/context-observation';
import type {ProjectDetail,RunnerStatusResponse,RunnerActionResponse,ResolveHumanRequest,ReviewDependenciesRequest,RunnerState} from '@agent/contracts';
import type {ProjectPlanner} from './Planner';
import {runnerLabels,activityExecution,readObservation,type RunnerViewState,type SessionView} from './runner-view';
export {runnerLabels,activityExecution};
type RunnerCall=['status'|'start'|'stop'|'resume'|'repair',Record<string,never>?]|['resolve-human',ResolveHumanRequest]|['review-dependencies',ReviewDependenciesRequest];
type RunnerResponse=Omit<RunnerActionResponse,'runner'>&{runner:RunnerViewState|null;session?:RunnerStatusResponse['session'];sessionInfo?:SessionView};
const active=(s:RunnerViewState|null)=>s?.phase==='PREPARING'||s?.phase==='WAITING_COMMIT'||s?.phase==='WAITING_CI';
const resumable=(s:RunnerViewState|null)=>s?.phase==='INTERRUPTED'||s?.phase==='EXPIRED'||s?.phase==='STOPPED';
export function useRunner(project:ProjectDetail,planner:ProjectPlanner,eligible:boolean){
 const base='projects/'+project.id+'/runner';
 const [state,setState]=useState<RunnerViewState|null>(null),[session,setSession]=useState<RunnerStatusResponse['session']>('NONE'),[sessionInfo,setSessionInfo]=useState<SessionView|null>(null),[ticket,setTicket]=useState(''),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[launching,setLaunching]=useState(false),[awaitingActivation,setAwaitingActivation]=useState(false);
 const alive=useRef(true),lock=useRef<{action:RunnerCall[0]}|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function call(...[action,data={}]:RunnerCall){
 if(lock.current&&!(action==='stop'&&lock.current.action==='status'))return;const op={action};lock.current=op;if(action!=='status')setBusy(true);if(['start','resume','repair'].includes(action))setLaunching(true);
 try{const result=action==='status'?await api<RunnerResponse>(base):await api<RunnerResponse>(base+'/'+action,data);if(!alive.current||lock.current!==op)return;setState(result.runner);const isStatus=action==='status';if(isStatus){setSession(result.session||'NONE');setSessionInfo(result.sessionInfo||null)}else if(['start','resume','repair'].includes(action)){setSession('NONE');setSessionInfo(null)}setReady(true);setError('');setAwaitingActivation(old=>nextActivation(old,{action,runner:result.runner,session:isStatus?result.session:'NONE',sessionInfo:result.sessionInfo,ticket:result.ticket}));setTicket(result.runner?.phase==='WAITING_COMMIT'&&(!isStatus||result.session==='NONE')?(result.ticket||''):'')}
 catch(e){if(alive.current&&lock.current===op){setError(e instanceof Error?e.message:String(e));setReady(false)}}finally{if(lock.current===op){lock.current=null;if(alive.current){setBusy(false);setLaunching(false)}}}
 }
 useEffect(()=>{if(eligible&&planner.ready)call('status')},[eligible,planner.ready,base]);
 useEffect(()=>{if(!(active(state)||state?.phase==='NEXT_READY')||error)return;const t=setTimeout(()=>call('status'),2000);return()=>clearTimeout(t)},[state,error]);
 const generic=planner.state?.context?.schema===2&&!state?.wbs||state?.schema===2;
 const canResume=eligible&&ready&&planner.current&&(generic?resumable(state):(state?.canResumeDependency===true||(resumable(state)&&!state?.commit&&(!!state?.history?.length||state?.wbs==='T01.001'))));
 function start(){if(canResume){if(window.confirm('Confirma que no hay una intervención previa de ChatGPT en curso ni un commit pendiente para esta actividad. Se comprobará que la rama no cambió antes de reanudar.'))call('resume');return}if(state?.phase==='NEXT_READY'||generic&&state?.phase==='COMPLETED'){call('start');return}if(window.confirm('¿Preparar ejecución en una rama aislada? La sesión se autoriza en el componente de ChatGPT. No se modifica la rama base.'))call('start')}
 return {state,session,sessionInfo,generic,ticket,ready,busy,error,launching,awaitingActivation,call,start,active:active(state)||state?.phase==='NEXT_READY',canStart:eligible&&ready&&planner.current&&!!planner.state?.plan&&(!generic||planner.state.phase==='PLAN_REVIEWED')&&!!planner.config.github?.permissions?.push&&(!state||state.phase==='NEXT_READY'||generic&&state.phase==='COMPLETED'||canResume)&&!busy&&!planner.busy};
}
export type RunnerView=ReturnType<typeof useRunner>;
export function RunnerNotice({runner:r,chatUrl}:{runner:RunnerView;chatUrl?:string}){
 const s=r.state;
 const [evidence,setEvidence]=useState('');
 const [selected,setSelected]=useState<string[]>([]);
 useEffect(()=>setSelected([]),[s?.projectId,s?.proposalHash,s?.dependencyReview?.reviewedAt]);
 const observation=readObservation(r.sessionInfo?.contextObservation||s?.contextObservation);
 const handoff=buildHandoff(s);
 const candidates=s?.reviewCandidates||[];
 const key=(c:NonNullable<RunnerViewState['reviewCandidates']>[number])=>c.activityId+':'+c.index;
 const chosen=candidates.filter(c=>selected.includes(key(c)));
 const next=s?.next;
 if(!s&&!r.error)return null;

 return <div className="callout" role="status"><strong>{(s?runnerLabels[s.phase]:undefined)||'Runner piloto'}</strong>{s&&<><p>{s.wbs} · {s.title} · <code>{s.branch}</code></p><div className="actions"><a className="secondary" href={'https://github.com/'+s.repository+'/tree/'+s.branch} target="_blank" rel="noreferrer">Abrir rama de desarrollo</a><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(s.branch)}catch{window.prompt('Rama de desarrollo',s.branch)}}}>Copiar rama</button></div></>}{s?.message&&<p>{s.message}</p>}
 {r.error&&<p className="inline-error" role="alert">{r.error} <button className="secondary" onClick={()=>r.call('status')}>Consultar estado</button></p>}
 {s?.phase==='HUMAN_REQUIRED'&&candidates.length>0&&<details open><summary>Revisar condiciones del plan (todas las actividades pendientes)</summary><p>Marca solo los textos que duplican las dependencias técnicas indicadas y no requieren credenciales, decisión ni aprobación externa. Las condiciones no marcadas seguirán bloqueando. Las marcadas exigirán CI aprobado de todas sus dependencias. No se cambia el plan original.</p>{candidates.map(c=><div key={key(c)} style={{padding:'8px 0'}}><label style={{display:'flex',gap:'8px',alignItems:'flex-start'}}><input type="checkbox" checked={selected.includes(key(c))} disabled={r.busy} onChange={e=>setSelected(old=>e.target.checked?[...old,key(c)]:old.filter(k=>k!==key(c)))}/><span><strong>{c.wbs} · {c.title}</strong><br/>{c.text}<br/><small>Depende de: {c.dependencyLabels.join(' / ')}</small></span></label></div>)}<button className="secondary" disabled={!chosen.length||r.busy} onClick={()=>{if(window.confirm('Confirmo que las condiciones seleccionadas son solo prerrequisitos técnicos y no requieren aprobación humana adicional. Las demás condiciones se mantienen.'))r.call('review-dependencies',{proposalHash:s.proposalHash,selections:chosen.map(({activityId,index,text})=>({activityId,index,text}))})}}>Guardar clasificación ({chosen.length})</button></details>}
 {s?.canResumeDependency&&<p>La dependencia técnica ya tiene evidencia CI. Presiona Play para verificar la rama y reanudar; no se repetirá la actividad aprobada.</p>}
 {s?.resolvedBlockers?.map(x=><p key={x.text}>Dependencia satisfecha: {x.text} · CI <a href={'https://github.com/'+s.repository+'/actions/runs/'+x.runId} target="_blank" rel="noreferrer">{x.runId}</a></p>)}
 {s?.schema===2&&s.phase==='HUMAN_REQUIRED'&&next&&<div><p>Registra cómo se resolvió el impedimento o se aceptó la actividad humana. No se registra como CI aprobado.</p><textarea aria-label="Evidencia de intervención" value={evidence} onChange={e=>setEvidence(e.target.value)} maxLength={2000}/><button className="secondary" disabled={!evidence.trim()||r.busy} onClick={()=>{if(window.confirm('Confirmo que la intervención indicada ha sido resuelta y la evidencia es correcta.'))r.call('resolve-human',{proposalHash:s.proposalHash,activityId:next.id,evidence})}}>Registrar resolución</button></div>}
 {s?.schema===2&&s.phase==='CI_FAILED'&&<div><p>El commit fallido se conserva. Puedes autorizar una reparación sobre la misma rama y archivos revisados. Máximo dos intentos por actividad.</p><button className="secondary" disabled={r.busy||(s.repairAttempts||[]).filter(x=>x.activityId===s.activityId).length>=2} onClick={()=>{if(window.confirm('¿Autorizar una reparación del CI fallido con el mismo alcance? Se requiere una nueva sesión de ChatGPT.'))r.call('repair')}}>Preparar reparación</button></div>}
 {r.sessionInfo?.reason&&<p>Sesión MCP: {r.sessionInfo.reason}</p>}
 {s?.schema===2&&observation&&<details open={observation.warning||undefined}><summary>Contexto observable de la última sesión{observation.warning?' · revisar handoff':''}</summary><p>{observation.estimatedTokens.toLocaleString('es-CL')} tokens estimados de contexto MCP de actividad · {observation.claimed} actividades recuperadas de {observation.requests} solicitudes emitidas.</p><p>{observation.bytes.toLocaleString('es-CL')} bytes JSON; umbral orientativo: {observation.warningThreshold.toLocaleString('es-CL')} tokens. Estimación bytes/4, no incluye conversación, razonamiento, GitHub, planificación ni presupuesto restante. No detiene la ejecución.</p>{observation.warning&&<p role="alert">Considera cerrar esta sesión en un punto seguro y preparar un handoff.</p>}</details>}
 {handoff&&<div className="actions"><button className="secondary" onClick={async()=>{const checkpoint=JSON.stringify(handoff,null,2);try{await navigator.clipboard.writeText(checkpoint)}catch{window.prompt('Copia el checkpoint informativo',checkpoint)}}}>Copiar checkpoint / handoff</button></div>}
 {s?.schema===2&&r.sessionInfo?.lastSeen&&<p>Última comunicación MCP: {new Date(r.sessionInfo.lastSeen).toLocaleTimeString('es-CL')}.</p>}
 {s?.next&&<p>Siguiente: {s.next.wbs} · {s.next.title}</p>}{!!s?.history?.filter(x=>x.conclusion==='success').length&&<p>{s.history.filter(x=>x.conclusion==='success').length} actividades con CI aprobado.</p>}
 {s?.phase==='NEXT_READY'&&<p>Presiona Play para preparar la solicitud de esta actividad. Activa la sesión en el componente de ChatGPT. Las siguientes solicitudes se prepararán al aprobarse su predecesora.</p>}
 {s?.phase==='WAITING_COMMIT'&&r.session==='ACTIVE'&&<p>Sesión de ChatGPT activa. Esperando desarrollo y CI; no se requiere otra solicitud manual.</p>}
 {s?.phase==='WAITING_COMMIT'&&r.session!=='ACTIVE'&&<p>{s.reconcileOnly?'Reconciliando el commit existente, sin solicitar otra actividad.':r.awaitingActivation?'Esperando autorización de la sesión MCP. Sigue las instrucciones del diálogo.':'Consultando el estado de la sesión MCP.'}</p>}
 {s?.commit&&<p>Commit: <a href={'https://github.com/'+s.repository+'/commit/'+s.commit} target="_blank" rel="noreferrer"><code>{s.commit.slice(0,7)}</code></a> · {s.schema===2?'Alcance revisado':s.contractVerified?'Contratos comprobados':'Pendiente'}</p>}
 {s?.runId&&<p>CI: <a href={'https://github.com/'+s.repository+'/actions/runs/'+s.runId} target="_blank" rel="noreferrer">{s.runId}</a> · {s.conclusion||'En verificación'}</p>}
 </div>
}
