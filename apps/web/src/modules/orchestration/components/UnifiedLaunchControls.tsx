import React,{useEffect,useState} from 'react';
import type {UnifiedLaunchPhase} from '@agent/contracts';
import {Badge,Icon,Modal} from '../../../shared/components';
import {CopyField} from '../../../shared/components/CopyField';
import {unifiedExecutionEnabled} from '../../../config/unified-preview';
import {useLocalCdStatus} from '../hooks/useLocalCdStatus';
import {useUnifiedLaunch} from '../hooks/useUnifiedLaunch';
const labels:Record<UnifiedLaunchPhase,string>={WAITING_LINK:'Esperando ChatGPT',LINKED:'Planificación vinculada',PLAN_VALIDATED:unifiedExecutionEnabled?'Plan validado · preparando ejecución':'Plan validado · sin ejecución',RUNNING:'Ejecución registrada',PAUSED:'Pausada',STOPPED:'Detenida',EXPIRED:'Vencida'};
export function UnifiedLaunchControls({projectId,projectName,eligible,blockedReason,recovering=false,repository,planningOnly=false}:{projectId:string;projectName:string;eligible:boolean;blockedReason?:string;recovering?:boolean;repository?:string;planningOnly?:boolean}){
 const cd=useLocalCdStatus(repository);
 const launch=useUnifiedLaunch(projectId),[open,setOpen]=useState(false);
 useEffect(()=>{if(launch.status&&launch.status.phase!=='WAITING_LINK')setOpen(false)},[launch.status?.phase]);
 async function start(){
  setOpen(true);
  if(!launch.prompt&&!launch.status)await launch.issue();
 }
 async function stop(){if(window.confirm('¿Detener esta sesión v8.1? Se revocan nuevas actividades; un commit ya iniciado puede terminar.')){if(await launch.stop())setOpen(false)}}
 return <>
  <Badge>{launch.status?labels[launch.status.phase]:unifiedExecutionEnabled?'Ejecución unificada v8.1':planningOnly?'Planificación v9':'Vista previa v8.1'}</Badge>
  {!planningOnly&&cd.enabled&&<Badge>{cd.connected?'CD local · VS Code conectado':'CD local · conecta VS Code'}</Badge>}
  <button className="secondary" disabled={!launch.status||launch.busy} onClick={()=>{void stop()}}><Icon name="stop" size={14}/> Stop</button>
  <button className="primary" title={unifiedExecutionEnabled?'Autorizar planificación y ejecución de actividades AGENT en rama aislada con CI, sin merge ni despliegue.':'Autorizar planificación con EDT, GitHub y Pstack configurados. Esta vista previa no modifica repositorios.'} disabled={!launch.ready||launch.busy||(!launch.status&&(!eligible||!planningOnly&&!cd.ready))||(!!launch.status&&!launch.prompt)} onClick={()=>{void start()}}><Icon name="play" size={14}/> {launch.prompt?'Ver prompt':recovering?'Reanudar':planningOnly?'Planificar con MCP':'Play'}</button>
  {!planningOnly&&cd.enabled&&!cd.connected&&!launch.status&&<span className="muted" role="status">Vincula ACC Connector al repositorio de este proyecto.</span>}
  {blockedReason&&!launch.status&&<span className="muted" role="status">{blockedReason}</span>}
  {launch.error&&<button className="secondary" title={launch.error} onClick={()=>{void launch.refresh()}}>Consultar estado v8.1</button>}
  {open&&<Modal title={launch.prompt?'Iniciar en ChatGPT Desktop':'Preparando proyecto v8.1'} onClose={()=>setOpen(false)} closeDisabled={launch.busy}>
   <strong>{projectName}</strong>
   {launch.prompt?<><p>Envía este único prompt en ChatGPT Desktop. El workspace se vinculará y {unifiedExecutionEnabled?(recovering?'recuperará el plan y reconciliará la rama antes de continuar':'validará el plan e iniciará el desarrollo autorizado'):'preparará el plan'} sin pedir otro código. Si aparece dentro del chat, usa Open app in tab.</p><CopyField label="Prompt temporal para ChatGPT" value={launch.prompt} rows={8}/><p className="muted">{unifiedExecutionEnabled?'Play autoriza commits de actividades AGENT en la rama aislada. CI obligatorio; sin merge ni despliegue.':'Vista previa: planificación automática, sin cambios de repositorio.'}</p></>:launch.busy?<p role="status" aria-live="polite">Preparando contexto, metodología y alcance automáticamente…</p>:<p className="muted">No se generó un prompt. Cierra este panel y consulta el estado antes de volver a iniciar.</p>}
   {launch.error&&<p className="inline-error" role="alert">{launch.error}</p>}
  </Modal>}
 </>;
}
