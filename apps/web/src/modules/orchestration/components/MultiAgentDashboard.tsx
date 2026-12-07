import React,{useEffect,useRef,useState} from 'react';
import type {AgentSlot,MultiExecutionSnapshot,MultiWaiting,MultiRemoteIntent,ProjectDetail} from '@agent/contracts';
import type {ProjectPlanner} from '../../planning';
import {Badge,Icon,Panel,Metric,Modal} from '../../../shared/components';
import {CopyField} from '../../../shared/components/CopyField';
import {multiAgentRequest} from '../../../shared/services/http-client';
import {useLocalCdStatus} from '../hooks/useLocalCdStatus';

interface Status {state:string;snapshot:MultiExecutionSnapshot|null;waiting?:string;agents?:AgentSlot[];blocked?:MultiWaiting[];pendingRemote?:MultiRemoteIntent[];sessionRevocationConfirmed?:boolean|null;expiresAt?:number}
interface Launch {agentId:string;provider:'chatgpt';sessionId:string;prompt:string}
interface PlayReply {projectId:string;executionId:string;expiresAt:number;launches:Launch[]}
const phaseLabels:Record<string,string>={NOT_STARTED:'Sin ejecución',RUNTIME_BUSY:'Runtime reservado para otro lanzamiento',WAITING_AGENTS:'Esperando paneles',RUNNING:'Ejecutando',STOPPED:'Detenida',RECONCILE_REQUIRED:'Requiere reconciliación',RECONCILING:'Reconciliación',COMPLETED:'Completada',IDLE:'Sin integración activa',WAITING_CI:'CI del candidato',WAITING_CD:'CD del candidato',WAITING_REVIEW:'Revisión del PR',WAITING_PROMOTION:'Promoción pendiente',WAITING_MERGED_CI:'CI post-merge',WAITING_MERGED_CD:'CD post-merge',RESERVED:'Reservada',DEVELOPING:'En desarrollo',PR_OPEN:'PR abierto',VERIFYING:'Verificando',INTEGRATING:'Integrando',INTEGRATED:'Integrada y verificada',HUMAN_ACCEPTED:'Aceptada',BLOCKED:'Bloqueada',CANCELLED:'Cancelada',PENDING:'Pendiente',AVAILABLE:'Panel conectado',UNAVAILABLE:'Panel no conectado',DEPENDENCIES:'Dependencias',HUMAN:'Aceptación humana',BLOCKER:'Impedimento',PATH_CONFLICT:'Conflicto de rutas',CAPACITY:'Capacidad ocupada',NO_AGENT:'Sin agente',RECONCILIATION:'Reconciliación'};
const label=(v:string|undefined)=>v?(phaseLabels[v]??v):'—';
export function MultiAgentDashboard({project,planner}:{project:ProjectDetail;planner:ProjectPlanner}){
 const id=project.id,plan=planner.state?.plan,repo=planner.config.github?.repository,cd=useLocalCdStatus(repo);
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[agentCount,setAgentCount]=useState<1|2>(2),[launches,setLaunches]=useState<Launch[]>([]),[showLaunches,setShowLaunches]=useState(false),[human,setHuman]=useState<string|null>(null),[evidence,setEvidence]=useState('');
 const mounted=useRef(true),actionLock=useRef(false),pollLock=useRef(false),requestVersion=useRef(0);
 useEffect(()=>{
  mounted.current=true;
  const refresh=async()=>{if(actionLock.current||pollLock.current)return;pollLock.current=true;const version=requestVersion.current;try{const next=await multiAgentRequest<Status>(id);if(mounted.current&&version===requestVersion.current&&!actionLock.current){setStatus(next);setError('');if(next.state!=='WAITING_AGENTS'){setLaunches([]);setShowLaunches(false)}}}catch{if(mounted.current&&version===requestVersion.current)setError('Estado de ACC no disponible. Consulta el backend antes de continuar.')}finally{pollLock.current=false}};
  void refresh();const timer=setInterval(()=>void refresh(),3000);
  return()=>{mounted.current=false;clearInterval(timer);requestVersion.current++};
 },[id]);
 const s=status?.snapshot,active=status?.state==='RUNNING'||status?.state==='WAITING_AGENTS';
 const canPlay=status?.state==='NOT_STARTED'&&!error&&!busy&&planner.current&&planner.state?.phase==='PLAN_REVIEWED'&&!!plan&&!!repo&&cd.ready;
 async function action<T>(kind:'play'|'stop'|'accept-human',data:unknown,handle:(result:T)=>void){
  if(actionLock.current)return;actionLock.current=true;requestVersion.current++;setBusy(true);setError('');
  try{const result=await multiAgentRequest<T>(id,kind,data);if(mounted.current)handle(result)}
  catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Operación no confirmada. Consulta ACC.')}
  finally{actionLock.current=false;if(mounted.current)setBusy(false)}
 }
 function play(){
  if(!canPlay||!plan)return;
  if(!window.confirm('Autorizar este plan revisado para '+agentCount+' agente(s) ChatGPT Desktop, ramas experimentales, PR nativo y doble CI/CD. Confirma que los agentes tienen GitHub conectado, que mantendrás sus paneles activos y que aceptas una prueba experimental. No se modifica main ni se despliega.'))return;
  void action<PlayReply>('play',{proposalHash:plan.proposalHash,agentCount,experimentalHostConfirmed:true},r=>{setLaunches(r.launches);setShowLaunches(true);setStatus({state:'WAITING_AGENTS',snapshot:null})});
 }
 function stop(){
  if(!active||!window.confirm('¿Detener todos los despachos? Un commit o merge ya iniciado puede terminar; ACC conserva sus reservas y evidencia.'))return;
  void action<Status>('stop',{},r=>{setStatus(r);setLaunches([]);setShowLaunches(false)});
 }
 function accept(){
  if(!human||!plan||!evidence.trim()||!window.confirm('Confirmo la aceptación humana de esta actividad.'))return;
  void action<Status>('accept-human',{proposalHash:plan.proposalHash,activityId:human,evidence:evidence.trim()},r=>{setStatus(r);setHuman(null);setEvidence('')});
 }
 const total=plan?.activities.length??project.activities.length,done=(s?.integrations.length??0)+(s?.humanEvidence.length??0);
 const agentSlots=status?.agents??[];
 return <section aria-label="Panel multiagente v9">
 <Panel title="Control de ejecución multiagente · v9 experimental"><div className="panel-body">
 <div className="actions"><Badge>{label(status?.state)}</Badge><Badge tone={cd.connected?'good':''}>{cd.connected?'CD local · VS Code conectado':'CD local · conecta VS Code'}</Badge><label className="field">Agentes <select value={agentCount} disabled={busy||status?.state!=='NOT_STARTED'} onChange={e=>setAgentCount(e.target.value==='1'?1:2)}><option value={1}>1 · ChatGPT</option><option value={2}>2 · ChatGPT + ChatGPT</option></select></label><button className="primary" disabled={!canPlay} onClick={play}><Icon name="play" size={14}/> Play v9</button><button className="secondary" disabled={!active||busy} onClick={stop}><Icon name="stop" size={14}/> Stop</button>{launches.length>0&&<button className="secondary" onClick={()=>setShowLaunches(true)}>Ver autorizaciones</button>}</div>
 {!planner.current||planner.state?.phase!=='PLAN_REVIEWED'?<p className="muted">Prepara y aprueba primero el plan y sus archivos exactos. Esta versión experimental utiliza revisión explícita, no planificación autónoma v9 todavía.</p>:null}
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
