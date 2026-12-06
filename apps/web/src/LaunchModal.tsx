import React,{useEffect,useRef,useState} from 'react';
import type {ProjectDetail} from '@agent/contracts';
import type {PlanningChannel} from './PlanningChannel';
import type {RunnerView} from './Runner';
import {Modal,Icon} from './components';
import {clientFeatures,chatLaunchHelp} from './feature-flags';
import {planningLaunch,executionLaunch,availableLaunchCode,validLaunchCode} from './launch-view';

export function planningRequest(ticket:unknown):string{
 if(!validLaunchCode(ticket))return '';
 return 'Recupera el contexto con get_project_plan_context_v7 y registra el plan con submit_project_plan_v7. Incluye paths: lista de archivos exactos a modificar o crear por actividad AGENT; [] en otros modos. No incluyas credenciales, configuración de CI ni rutas protegidas. Código temporal: '+ticket+'. Solo planificación; no modifiques repositorios. Registra los prerrequisitos entre actividades únicamente en dependencies (IDs de actividades), no en blockers. Usa blockers solo para impedimentos concretos no resueltos que necesitan intervención externa; si no existen, devuelve []. No inventes impedimentos ni elimines aprobaciones humanas reales. Si submit_project_plan_v7 confirma RECEIVED, informa que el plan está listo para revisión local; no abras otro Runner automáticamente. No autorices ni inicies desarrollo; la aprobación y Play ocurren en el dashboard. Si el usuario trabaja en Desktop y ya tiene el Conversation Panel abierto, no abras otro Runner.';
}
function CopyField({value,label,rows=2}:{value:string;label:string;rows?:number}){
 const [feedback,setFeedback]=useState(''),input=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>setFeedback(''),[value]);
 async function copy(){
  try{await navigator.clipboard.writeText(value);setFeedback('Copiado al portapapeles.')}
  catch{input.current?.focus();input.current?.select();setFeedback('Selecciona y copia el texto con Ctrl+C.')}
 }
 return <div className="launch-copy"><label><span>{label}</span><textarea ref={input} aria-label={label} readOnly value={value} rows={rows} spellCheck={false} onFocus={e=>e.target.select()}/></label><div className="actions"><button type="button" className="secondary" onClick={copy}><Icon name={feedback.startsWith('Copiado')?'check':'copy'} size={15}/> {feedback.startsWith('Copiado')?'Copiado':'Copiar'}</button><small role="status">{feedback}</small></div></div>
}
export interface ProjectLaunchProps {project:Pick<ProjectDetail,'name'>;channel:PlanningChannel;runner:RunnerView;chatUrl?:string}
export function ProjectLaunchModal({project,channel,runner,chatUrl}:ProjectLaunchProps){
 const execution=executionLaunch(runner),planning=planningLaunch(channel);
 const kind=execution?'execution':planning?'planning':null;
 if(!kind)return null;
 const isExecution=kind==='execution',phase=isExecution?execution:planning;
 const isPreparing=phase==='preparing',busy=isExecution?runner.busy:channel.busy,error=isExecution?runner.error:channel.error;
 const value=isExecution?availableLaunchCode(runner):planningRequest(channel.ticket);
 const unavailable=isExecution&&['UNAVAILABLE','STOPPED','EXPIRED'].includes(runner.session);
 function cancel(){
  if(busy||isPreparing)return;
  if(window.confirm(isExecution?'¿Cancelar el inicio de la ejecución? Se revocarán las nuevas solicitudes MCP.':'¿Cancelar esta solicitud de planificación?'))isExecution?runner.call('stop'):channel.call('cancel');
 }
 const title=isExecution?'Autorizar ejecución en ChatGPT':'Iniciar planificación en ChatGPT';
 const help=chatLaunchHelp({generic:runner.state?.schema===2,web:clientFeatures.chatgptWeb});
 return <Modal title={title} onClose={cancel} closeDisabled={busy||isPreparing} closeLabel="Cancelar inicio">
  <div className="launch-summary"><span className="launch-icon"><Icon name="chat" size={23}/></span><div><strong>{project.name}</strong><small>{isExecution?(runner.state?.title||'Preparando primera actividad'):'Planificación de la EDT'}</small></div></div>
  {isPreparing?<p className="launch-state" role="status"><span className="launch-spinner"/> Preparando solicitud segura…</p>:<>
   <ol className="launch-steps">
    <li>Abre tu conversación de trabajo en ChatGPT Desktop. No necesitas copiar su URL.</li>
    {isExecution?<><li>Introduce el siguiente código en el campo <strong>Código de sesión</strong> de Agent Control Center, en el panel lateral derecho.</li><li>Presiona <strong>Autorizar ejecución</strong> en ese panel.</li></>:<li>Copia el mensaje de abajo, pégalo en el chat y envíalo. Solo iniciará la planificación.</li>}
   </ol>
   {value?<CopyField key={kind} label={isExecution?'Código temporal de sesión':'Mensaje para ChatGPT'} value={value} rows={isExecution?2:6}/>:<p className="inline-error" role="alert">{unavailable?'No se puede confirmar el estado de la sesión MCP. Consulta el estado antes de continuar.':'El código temporal no está disponible. Cancela la solicitud si no puedes continuar.'}</p>}
   {clientFeatures.chatgptWeb&&chatUrl&&<div className="launch-chat-link"><a className="primary" href={chatUrl} target="_blank" rel="noreferrer"><Icon name="arrow" size={15}/> Abrir acceso directo (opcional)</a></div>}
   {isExecution&&<details className="launch-help"><summary>¿No aparece el panel en ChatGPT?</summary><p>Copia esta instrucción en la conversación y envíala. {help.desktop?'Después abre Agent Control Center en el panel lateral de Desktop.':'Este proyecto usa el Runner anterior.'} Introduce el código en el panel, no en el mensaje del chat.</p><CopyField label="Instrucción para abrir el panel" value={'Ejecuta '+help.tool+'.'} rows={1}/>{help.webFallback&&<CopyField label="Alternativa ChatGPT Web" value="Ejecuta open_project_runner_v7." rows={1}/>}</details>}
   <div className="launch-state" role="status">{!error&&!unavailable?<><span className="launch-spinner"/> {isExecution?'Esperando confirmación de autorización desde MCP…':'Esperando que ChatGPT reciba la solicitud…'}</>:<>Confirmación pendiente. Comprueba el estado.</>}</div>
   <p className="muted launch-note">Esta ventana se cerrará automáticamente al recibir la confirmación. Copiar el texto no inicia la ejecución.</p>
  </>}
  {error&&<p className="inline-error" role="alert">{error}</p>}
  <div className="modal-actions">{!isPreparing&&<button type="button" className="secondary" disabled={busy} onClick={()=>isExecution?runner.call('status'):channel.call('sync')}>Consultar estado</button>}<button type="button" className="secondary" disabled={busy||isPreparing} onClick={cancel}>Cancelar inicio</button></div>
 </Modal>
}
