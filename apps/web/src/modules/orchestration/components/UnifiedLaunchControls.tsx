import React,{useEffect,useState} from 'react';
import type {UnifiedLaunchPhase} from '@agent/contracts';
import {Badge,Icon,Modal} from '../../../shared/components';
import {CopyField} from '../../../shared/components/CopyField';
import {useUnifiedLaunch} from '../hooks/useUnifiedLaunch';
const labels:Record<UnifiedLaunchPhase,string>={WAITING_LINK:'Esperando ChatGPT',LINKED:'Planificación vinculada',PLAN_VALIDATED:'Plan validado · sin ejecución',RUNNING:'Ejecución registrada',PAUSED:'Pausada',STOPPED:'Detenida',EXPIRED:'Vencida'};
export function UnifiedLaunchControls({projectId,projectName,eligible,blockedReason}:{projectId:string;projectName:string;eligible:boolean;blockedReason?:string}){
 const launch=useUnifiedLaunch(projectId),[open,setOpen]=useState(false);
 useEffect(()=>{if(launch.status&&launch.status.phase!=='WAITING_LINK')setOpen(false)},[launch.status?.phase]);
 async function start(){
  setOpen(true);
  if(!launch.prompt&&!launch.status)await launch.issue();
 }
 async function stop(){if(window.confirm('¿Revocar esta solicitud v8.1? No se iniciará ninguna ejecución.')){if(await launch.stop())setOpen(false)}}
 return <>
  <Badge>{launch.status?labels[launch.status.phase]:'Vista previa v8.1'}</Badge>
  <button className="secondary" disabled={!launch.status||launch.busy} onClick={()=>{void stop()}}><Icon name="stop" size={14}/> Stop</button>
  <button className="primary" title="Autorizar planificación con EDT, GitHub y Pstack configurados. Esta vista previa no modifica repositorios." disabled={!launch.ready||launch.busy||(!launch.status&&!eligible)||(!!launch.status&&!launch.prompt)} onClick={()=>{void start()}}><Icon name="play" size={14}/> {launch.prompt?'Ver prompt':'Play'}</button>
  {blockedReason&&<span className="muted" role="status">{blockedReason}</span>}
  {launch.error&&<button className="secondary" title={launch.error} onClick={()=>{void launch.refresh()}}>Consultar estado v8.1</button>}
  {open&&<Modal title={launch.prompt?'Iniciar en ChatGPT Desktop':'Preparando proyecto v8.1'} onClose={()=>setOpen(false)} closeDisabled={launch.busy}>
   <strong>{projectName}</strong>
   {launch.prompt?<><p>Envía este único prompt en ChatGPT Desktop. El workspace se vinculará y preparará el plan sin pedir otro código. Si aparece dentro del chat, usa Open app in tab.</p><CopyField label="Prompt temporal para ChatGPT" value={launch.prompt} rows={8}/><p className="muted">Vista previa: planificación automática, sin cambios de repositorio.</p></>:launch.busy?<p role="status" aria-live="polite">Preparando contexto, metodología y alcance automáticamente…</p>:<p className="muted">No se generó un prompt. Cierra este panel y consulta el estado antes de volver a iniciar.</p>}
   {launch.error&&<p className="inline-error" role="alert">{launch.error}</p>}
  </Modal>}
 </>;
}
