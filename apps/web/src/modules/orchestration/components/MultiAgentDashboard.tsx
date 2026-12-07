import React from 'react';
import type {ProjectDetail} from '@agent/contracts';
import type {ProjectPlanner} from '../../planning';
import {Badge,Icon,Panel,Metric,Modal} from '../../../shared/components';
import {CopyField} from '../../../shared/components/CopyField';
import {UnifiedLaunchControls} from './UnifiedLaunchControls';
import {HostProbe} from './HostProbe';
import {useMultiAgentDashboard} from '../hooks/useMultiAgentDashboard';

const phaseLabels:Record<string,string>={NOT_STARTED:'Sin ejecución',RUNTIME_BUSY:'Runtime reservado para otro lanzamiento',WAITING_AGENTS:'Esperando paneles',RUNNING:'Ejecutando',STOPPED:'Detenida',RECONCILE_REQUIRED:'Requiere reconciliación',RECONCILING:'Reconciliación',COMPLETED:'Completada',IDLE:'Sin integración activa',WAITING_CI:'CI del candidato',WAITING_CD:'CD del candidato',WAITING_REVIEW:'Revisión del PR',WAITING_PROMOTION:'Promoción pendiente',WAITING_MERGED_CI:'CI post-merge',WAITING_MERGED_CD:'CD post-merge',RESERVED:'Reservada',DEVELOPING:'En desarrollo',PR_OPEN:'PR abierto',VERIFYING:'Verificando',INTEGRATING:'Integrando',INTEGRATED:'Integrada y verificada',HUMAN_ACCEPTED:'Aceptada',BLOCKED:'Bloqueada',CANCELLED:'Cancelada',PENDING:'Pendiente',AVAILABLE:'Panel conectado',UNAVAILABLE:'Panel no conectado',DEPENDENCIES:'Dependencias',HUMAN:'Aceptación humana',BLOCKER:'Impedimento',PATH_CONFLICT:'Conflicto de rutas',CAPACITY:'Capacidad ocupada',NO_AGENT:'Sin agente',RECONCILIATION:'Reconciliación'};
const label=(v:string|undefined)=>v?(phaseLabels[v]??v):'—';
export function MultiAgentDashboard({project,planner}:{project:ProjectDetail;planner:ProjectPlanner}){
 const {plan,cd,status,busy,error,agentCount,setAgentCount,launches,showLaunches,setShowLaunches,human,setHuman,evidence,setEvidence,s,active,canPlay,play,stop,accept}=useMultiAgentDashboard(project,planner);
 const total=plan?.activities.length??project.activities.length,done=(s?.integrations.length??0)+(s?.humanEvidence.length??0);
 const agentSlots=status?.agents??[];
 return <section aria-label="Panel multiagente v9">
 <HostProbe key={project.id} projectId={project.id} enabled={status?.state==='NOT_STARTED'&&!busy}/>
 <Panel title="Control de ejecución multiagente · v9 experimental"><div className="panel-body">
 <div className="actions"><Badge>{label(status?.state)}</Badge><Badge tone={cd.connected?'good':''}>{cd.connected?'CD local · VS Code conectado':'CD local · conecta VS Code'}</Badge><label className="field">Agentes <select value={agentCount} disabled={busy||status?.state!=='NOT_STARTED'} onChange={e=>setAgentCount(e.target.value==='1'?1:2)}><option value={1}>1 · ChatGPT</option><option value={2}>2 · ChatGPT + ChatGPT</option></select></label><button className="primary" disabled={!canPlay} onClick={play}><Icon name="play" size={14}/> Play v9</button><button className="secondary" disabled={!active||busy} onClick={stop}><Icon name="stop" size={14}/> Stop</button>{launches.length>0&&<button className="secondary" onClick={()=>setShowLaunches(true)}>Ver autorizaciones</button>}</div>
 {!planner.state?.plan&&status?.state==='NOT_STARTED'&&<div className="callout"><strong>Planificación automática · sin escritura</strong><p>Solicita una propuesta por MCP. ACC la publicará para revisión local; después podrás autorizar los agentes.</p><UnifiedLaunchControls projectId={project.id} projectName={project.name} repository={undefined} eligible={planner.ready&&!!planner.config.github&&!!planner.config.pstack} planningOnly/></div>}
 {planner.state?.phase==='AWAITING_REVIEW'&&<p className="muted">Propuesta disponible. Revisa las actividades y aprueba el alcance antes de Play v9.</p>}
 {error&&<p className="inline-error" role="alert">{error}</p>}
 {status?.sessionRevocationConfirmed===false&&<p className="inline-error">La revocación remota no se confirmó. Detén los paneles y revisa ACC antes de continuar.</p>}
 {status?.state==='WAITING_AGENTS'&&<p role="status">Envía cada autorización en una conversación distinta y mantén los paneles abiertos. ACC no crea ramas hasta confirmar todos los heartbeats.</p>}
 {s&&<><div className="metrics"><Metric label="Actividades aceptadas" value={done+' / '+total} caption="Evidencia persistida"/><Metric label="Reservas" value={s.leases.length+' / '+s.maxConcurrent} caption="Ramas aisladas"/><Metric label="Integración" value={s.integrationSha.slice(0,7)} caption="SHA verificado"/><Metric label="Cola CI/CD" value={label(status?.waiting)} caption="Una integración a la vez"/></div>
 <div className="table-wrap"><table><thead><tr><th>Agente</th><th>Proveedor</th><th>Sesión</th><th>Actividad reservada</th></tr></thead><tbody>{agentSlots.map(a=><tr key={a.id}><td>{a.id}</td><td>{a.provider}</td><td>{label(a.state)}</td><td>{s.leases.find(l=>l.agentId===a.id)?.activityId??'—'}</td></tr>)}</tbody></table></div>
 <h3>Actividades y evidencias</h3><div className="table-wrap"><table><thead><tr><th>Actividad</th><th>Estado</th><th>Agente / rama</th><th>PR · CI · CD</th><th>Acción</th></tr></thead><tbody>{(plan?.activities??[]).map(a=>{
  const source=project.activities.find(x=>x.id===a.id),r=s.records.find(x=>x.activityId===a.id),w=status?.blocked?.find(x=>x.activityId===a.id),verified=s.integrations.find(x=>x.activityId===a.id),prIntent=s.remoteJournal.find(x=>x.state==='INTENT'&&x.operation.kind==='PR_OPEN'&&x.operation.activityId===a.id),pr=prIntent?.state==='INTENT'?s.remoteJournal.find(x=>x.state==='CONFIRMED'&&x.key===prIntent.operation.key):undefined;
  const n=verified?.prNumber??(pr?.state==='CONFIRMED'?pr.result.prNumber:undefined),canAccept=status?.state==='RUNNING'&&w?.reason==='HUMAN'&&!status.pendingRemote?.length&&!status.waiting?.startsWith('WAITING_MERGED');
  return <tr key={a.id}><td><strong>{source?.wbs??a.id}</strong><br/>{source?.title??a.objective}</td><td>{label(r?.phase??w?.reason??'PENDING')}</td><td>{r?.agentId??'—'}{r?.branch&&<details><summary>Rama</summary><code className="break-text">{r.branch}</code></details>}</td><td>{n?'PR #'+n:'—'}{verified&&<><br/>CI {verified.ciRunId} · CD {verified.localCd.status}<br/><code>{verified.candidateSha.slice(0,7)}</code></>}</td><td>{canAccept&&<button className="secondary" disabled={busy} onClick={()=>{setHuman(a.id);setEvidence('')}}>Aceptar</button>}</td></tr>
 })}</tbody></table></div>
 {status?.pendingRemote?.length? <p className="inline-error">Operaciones remotas sin confirmación: {status.pendingRemote.length}. No repitas escrituras.</p>:null}</>}
 </div></Panel>
 {showLaunches&&launches.length>0&&<Modal title="Vincular agentes independientes" onClose={()=>setShowLaunches(false)}><p>Abre una conversación nueva por agente, envía exclusivamente su prompt y mantén el panel activo. No compartas estas autorizaciones fuera de la conversación asignada.</p>{launches.map(l=><div key={l.sessionId}><h3>{l.agentId} · ChatGPT Desktop</h3><CopyField label={'Autorización temporal '+l.agentId} value={l.prompt} rows={5}/></div>)}</Modal>}
 {human&&<Modal title="Aceptar actividad humana" onClose={()=>{setHuman(null);setEvidence('')}}><label className="field">Evidencia de aceptación<textarea value={evidence} maxLength={2000} onChange={e=>setEvidence(e.target.value)} rows={4}/></label><button className="primary" disabled={busy||!evidence.trim()} onClick={accept}>Confirmar aceptación</button></Modal>}
 </section>
}
