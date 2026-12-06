import React,{useEffect,useState} from 'react';
import {safePath,type UnifiedLaunchPhase} from '@agent/contracts';
import {Badge,Icon,Modal} from '../../../shared/components';
import {CopyField} from '../../../shared/components/CopyField';
import {useUnifiedLaunch} from '../hooks/useUnifiedLaunch';
const labels:Record<UnifiedLaunchPhase,string>={WAITING_LINK:'Esperando ChatGPT',LINKED:'Planificación vinculada',PLAN_VALIDATED:'Plan validado · sin ejecución',RUNNING:'Ejecución registrada',PAUSED:'Pausada',STOPPED:'Detenida',EXPIRED:'Vencida'};
const lines=(s:string)=>s.split(/\r?\n/).map(p=>p.trim()).filter(Boolean);
export function UnifiedLaunchControls({projectId,projectName,eligible,developmentCount}:{projectId:string;projectName:string;eligible:boolean;developmentCount:number}){
 const launch=useUnifiedLaunch(projectId),[open,setOpen]=useState(false),[files,setFiles]=useState(''),[directories,setDirectories]=useState(''),[limit,setLimit]=useState(String(Math.min(100,Math.max(1,developmentCount)))),[confirmed,setConfirmed]=useState(false);
 const f=lines(files),d=lines(directories),n=Number(limit);
 const valid=f.length+d.length>0&&f.length+d.length<=200&&f.every(safePath)&&d.every(safePath)&&new Set(f).size===f.length&&new Set(d).size===d.length&&Number.isSafeInteger(n)&&n>=1&&n<=100;
 useEffect(()=>{if(launch.status&&launch.status.phase!=='WAITING_LINK')setOpen(false)},[launch.status?.phase]);
 async function stop(){if(window.confirm('¿Revocar esta solicitud v8.1? No se iniciará ninguna ejecución.')){if(await launch.stop())setOpen(false)}}
 return <>
  <Badge>{launch.status?labels[launch.status.phase]:'Vista previa v8.1'}</Badge>
  <button className="secondary" disabled={!launch.status||launch.busy} onClick={()=>{void stop()}}><Icon name="stop" size={14}/> Stop</button>
  <button className="primary" disabled={!launch.ready||launch.busy||(!launch.status&&!eligible)||(!!launch.status&&!launch.prompt)} onClick={()=>setOpen(true)}><Icon name="play" size={14}/> {launch.prompt?'Ver prompt':'Play'}</button>
  {launch.error&&<button className="secondary" title={launch.error} onClick={()=>{void launch.refresh()}}>Consultar estado v8.1</button>}
  {open&&<Modal title={launch.prompt?'Iniciar en ChatGPT Desktop':'Preparar proyecto v8.1'} onClose={()=>setOpen(false)} closeDisabled={launch.busy}>
   <strong>{projectName}</strong>
   {launch.prompt?<><p>Envía este único prompt en tu conversación de trabajo. ChatGPT abrirá el recurso y preparará el plan sin pedir otro código. Si aparece dentro del chat, usa Open app in tab.</p><CopyField label="Prompt temporal para ChatGPT" value={launch.prompt} rows={8}/><p className="muted">Esta vista previa termina en plan validado. No inicia commits.</p></>:<>
    <p>Define el alcance explícito antes de autorizar la planificación. Una ruta de directorio permite archivos dentro de ella, no archivos protegidos ni fuera de su límite.</p>
    <label>Archivos exactos (uno por línea)<textarea value={files} onChange={e=>setFiles(e.target.value)} rows={3} placeholder="README.md"/></label>
    <label>Directorios permitidos (uno por línea)<textarea value={directories} onChange={e=>setDirectories(e.target.value)} rows={3} placeholder="src"/></label>
    <label>Máximo de actividades AGENT<input type="number" min={1} max={100} value={limit} onChange={e=>setLimit(e.target.value)}/></label>
    <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Autorizo compartir la EDT, metodología e inventario de rutas con ChatGPT para esta planificación. No autorizo cambios de repositorio en la vista previa.</label>
    {!valid&&(files||directories)&&<p className="inline-error">Revisa rutas, duplicados y límites. No uses comodines, rutas protegidas ni la raíz.</p>}
    <button className="primary" disabled={!eligible||!valid||!confirmed||launch.busy||!launch.ready||!!launch.status} onClick={()=>{void launch.issue({files:f,directories:d,maxAgentActivities:n})}}>{launch.busy?'Preparando…':'Generar prompt'}</button>
   </>}
   {launch.error&&<p className="inline-error" role="alert">{launch.error}</p>}
  </Modal>}
 </>;
}
