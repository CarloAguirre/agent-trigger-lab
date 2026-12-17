import React,{useEffect,useState} from 'react';
import {type ExecutionProfile,type UnifiedLaunchPhase,type RunnerState} from '@agent/contracts';
import {Badge,Icon,Modal} from '../../../shared/components';
import {CopyField} from '../../../shared/components/CopyField';
import {unifiedExecutionEnabled,claudeCodeEnabled,globalModeEnabled} from '../../../config/unified-preview';
import {useLocalCdStatus} from '../hooks/useLocalCdStatus';
import {useUnifiedLaunch} from '../hooks/useUnifiedLaunch';
import {runnerLabels} from '../domain/runner-view';
const labels:Record<UnifiedLaunchPhase,string>={WAITING_LINK:'Esperando ChatGPT',LINKED:'Planificando',PLAN_VALIDATED:'Plan validado',RUNNING:'En ejecución',PAUSED:'Pausada',STOPPED:'Detenida',EXPIRED:'Vencida'};
const compactRunnerLabels:Partial<Record<RunnerState['phase'],string>>={HUMAN_REQUIRED:'Validación humana',PROJECT_COMPLETED:'Completado',WAITING_COMMIT:'En desarrollo',WAITING_CI:'Verificando CI/CD',CI_FAILED:'CI fallido',NEXT_READY:'Actividad preparada',EXPIRED:'Vencida',INTERRUPTED:'Interrumpida'};
export function UnifiedLaunchControls({projectId,projectName,eligible,blockedReason,recovering=false,repository,runnerPhase,launch,profile}:{projectId:string;projectName:string;eligible:boolean;blockedReason?:string;recovering?:boolean;repository?:string;runnerPhase?:RunnerState['phase'];launch:ReturnType<typeof useUnifiedLaunch>;profile:ExecutionProfile}){
 const [open,setOpen]=useState(false);
 const isClaude=globalModeEnabled?profile.agent==='CLAUDE':claudeCodeEnabled;
 const cd=useLocalCdStatus(repository,globalModeEnabled?(isClaude||profile.localCd):undefined,isClaude?'CLAUDE':'DESKTOP');
 useEffect(()=>{if(launch.status&&launch.status.phase!=='WAITING_LINK')setOpen(false)},[launch.status?.phase]);
 async function start(){
  if(!isClaude)setOpen(true);
  if(!launch.prompt&&!launch.status){if(globalModeEnabled)await launch.issue({profile});else await launch.issue();}
 }
 async function stop(){if(window.confirm(isClaude?'¿Pausar el desarrollo? ACC detendrá los agentes y preservará los checkpoints recuperables antes de permitir Reanudar.':'¿Detener esta sesión v8.1? Se revocan nuevas actividades; un commit ya iniciado puede terminar.')){if(await launch.stop())setOpen(false)}}
 const phaseLabel=launch.stopping?'Deteniendo…':launch.status?(isClaude&&launch.status.phase==='WAITING_LINK'?'Iniciando Claude':labels[launch.status.phase]):runnerPhase?(compactRunnerLabels[runnerPhase]||runnerLabels[runnerPhase]):launch.ready&&eligible&&cd.ready?'Listo para iniciar':'Pendiente';
 const cdRelevant=cd.enabled&&(eligible||!!launch.status);
 const cdHint=cdRelevant&&!cd.connected?(isClaude?'Conecta Claude en VS Code':'Conecta VS Code'):cdRelevant&&!launch.status&&!cd.ready?'CD local ocupado':'';
 const playHint=!launch.status?(blockedReason||(!eligible?'Revisa las integraciones y requisitos del proyecto.':(cdHint==='Conecta VS Code'||cdHint==='Conecta Claude en VS Code')?'Vincula ACC Connector al repositorio de este proyecto.':cdHint)):undefined;
 const playTitle=playHint||(profile.postgres?'Autorizar rama aislada, PostgreSQL local por proyecto, migraciones y CI; sin merge ni despliegue.':unifiedExecutionEnabled?'Autorizar planificación y ejecución de actividades AGENT en rama aislada con CI, sin merge ni despliegue.':'Autorizar planificación con EDT, GitHub y Pstack configurados. Esta vista previa no modifica repositorios.');
 return <>
  <span className="project-launch-actions" role="group" aria-label="Control de ejecución" title={playHint||undefined}>
  <Badge>{phaseLabel}</Badge>

  {cdHint&&<span className="project-launch-hint" role="status">{cdHint}</span>}
  <button className="secondary" disabled={!launch.status||launch.busy} onClick={()=>{void stop()}}><Icon name="stop" size={14}/> {launch.stopping?'Guardando pausa…':'Stop'}</button>
  <button className="primary" title={playTitle} disabled={!launch.ready||launch.busy||(!launch.status&&(!eligible||!cd.ready))||(!!launch.status&&!launch.prompt)} onClick={()=>{void start()}}><Icon name="play" size={14}/> {launch.prompt?'Ver prompt':recovering?'Reanudar':'Play'}</button>
  {launch.error&&<button className="secondary" title={launch.error} onClick={()=>{void launch.refresh()}}>Consultar estado</button>}
  </span>
  {open&&<Modal title={launch.prompt?'Iniciar en ChatGPT Desktop':'Preparando proyecto v8.1'} onClose={()=>setOpen(false)} closeDisabled={launch.busy}>
   <strong>{projectName}</strong>
   {launch.prompt?<><p>Envía este único prompt en ChatGPT Desktop. El workspace se vinculará y {unifiedExecutionEnabled?(recovering?'recuperará el plan y reconciliará la rama antes de continuar':'validará el plan e iniciará el desarrollo autorizado'):'preparará el plan'} sin pedir otro código. Si aparece dentro del chat, usa Open app in tab.</p><CopyField label="Prompt temporal para ChatGPT" value={launch.prompt} rows={8}/><p className="muted">{unifiedExecutionEnabled?'Play autoriza commits de actividades AGENT en la rama aislada. CI obligatorio; sin merge ni despliegue.':'Vista previa: planificación automática, sin cambios de repositorio.'}</p></>:launch.busy?<p role="status" aria-live="polite">Preparando contexto, metodología y alcance automáticamente…</p>:<p className="muted">No se generó un prompt. Cierra este panel y consulta el estado antes de volver a iniciar.</p>}
   {launch.error&&<p className="inline-error" role="alert">{launch.error}</p>}
  </Modal>}
 </>;
}
