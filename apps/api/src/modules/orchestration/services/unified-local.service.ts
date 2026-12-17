import {canPrepareUnifiedLaunch,canResumeUnifiedRunner,unifiedId,validLaunchSelection,executionProfileOf,requiresVisualGate,type ExecutionProfile,type UnifiedLaunchRequest,type UnifiedLaunchStatus,type ProjectDetail,type Integrations,type PlannerState,type RunnerState} from '@agent/contracts';
import {planningSourceAuthority} from '@agent/contracts/planning';
import {verifyReviewedPlan} from '../domain/general-state.js';
import {deriveUnifiedScope} from '../domain/unified-launch-policy.js';
import type {createUnifiedLaunchLifecycle,UnifiedLaunchRecord} from './unified-launch-lifecycle.js';
type Lifecycle=ReturnType<typeof createUnifiedLaunchLifecycle>;
interface Dependencies{
 lifecycle:Lifecycle;
 active():Promise<UnifiedLaunchRecord|null>;
 project(id:string):Promise<ProjectDetail>;
 current(id:string):Promise<{version:number;integrations:Integrations;planner:PlannerState|null;planRevisionHash?:string|null}>;
 recoverySource?(id:string,revision:string):Promise<UnifiedLaunchRecord|null>;
 runner?(id:string):Promise<RunnerState|null>;
 prepare(project:ProjectDetail,config:Integrations):Promise<PlannerState>;
 assertIdle(id:string,profile?:ExecutionProfile):Promise<void>;
 globalMode?:boolean;
 assertOwned():void;
 dispatchClaude?:(launchId:string,bootstrap:string)=>Promise<void>;
 drainClaude?:(launchId:string)=>Promise<void>;
 execution?:{stop(id:string):Promise<UnifiedLaunchStatus>;expire(id:string):Promise<UnifiedLaunchStatus>;observe?(id:string):Promise<UnifiedLaunchStatus>};
}
export interface UnifiedLocalPort{
 issue(projectId:string,selection?:UnifiedLaunchRequest):Promise<{status:UnifiedLaunchStatus;prompt:string}>;
 active(projectId:string):Promise<UnifiedLaunchStatus|null>;
 stop(projectId:string,launchId:string):Promise<UnifiedLaunchStatus>;
}
// Play chooses the server runtime's preview or execution intent. No caller
// can change scope or elevate the intent. The store enforces the atomic
// current-project fence even if config changes during the GitHub reads.
export function createUnifiedLocalService(d:Dependencies):UnifiedLocalPort{
 let issuing=false;
 const stopping=new Map<string,Promise<UnifiedLaunchStatus>>();
 function id(value:string){if(!unifiedId(value))throw Error('Proyecto inválido')}
 async function activeRecord(){
  d.assertOwned();const record=await d.active();if(!record)return null;
  const s=await (d.execution?.observe?d.execution.observe(record.grant.id):(d.execution??d.lifecycle).expire(record.grant.id));
  return s.phase==='EXPIRED'||s.phase==='STOPPED'?null:s;
 }
 async function deliver(status:UnifiedLaunchStatus,bootstrap:string,prompt:string,selection?:{profile:ExecutionProfile}){
  if(d.globalMode?selection?.profile.agent!=='CLAUDE':!d.dispatchClaude)return {status,prompt};
  if(!d.dispatchClaude)throw Error('Claude no disponible');
  try{await d.dispatchClaude(status.launchId,bootstrap);return {status,prompt:''}}catch{try{await (d.execution??d.lifecycle).stop(status.launchId)}catch{}throw Error('Claude local no confirmó el inicio; no se reintenta automáticamente')}
 }
 async function issue(projectId:string,request:UnifiedLaunchRequest={}){
  id(projectId);
  if(!validLaunchSelection(request)||d.globalMode!==true&&Object.hasOwn(request,'profile')||d.globalMode===true&&!Object.hasOwn(request,'profile'))throw Error('Selecciona un agente y perfil de ejecución');
  const selection=Object.hasOwn(request,'profile')?request as {profile:ExecutionProfile}:undefined;
  if(issuing)throw Error('Ya se está preparando una solicitud');
  if(stopping.size)throw Error('ACC está finalizando la pausa; vuelve a consultar el estado');
  issuing=true;
  try{
   d.assertOwned();
   if(await activeRecord())throw Error('Existe una autorización activa');
   const project=await d.project(projectId),current=await d.current(projectId);
   if(!canPrepareUnifiedLaunch(current.planner)){
    if(!d.execution||!d.recoverySource||!d.runner||!current.planRevisionHash||current.planner?.phase!=='PLAN_REVIEWED')throw Error('El proyecto ya tiene un plan; no se reemplaza automáticamente');
    const prior=await d.recoverySource(projectId,current.planRevisionHash),runner=await d.runner(projectId);
    if(!prior||!runner||runner.schema!==2||!canResumeUnifiedRunner(runner.phase))throw Error('No hay ejecución unificada reanudable');
    verifyReviewedPlan(project,current.integrations,current.planner,runner);
    if(selection){const expected=executionProfileOf(runner);if(selection.profile.agent!==expected.agent||selection.profile.localCd!==expected.localCd||selection.profile.integrationPr!==expected.integrationPr||selection.profile.maxAgents!==expected.maxAgents||selection.profile.efficiency!==expected.efficiency||selection.profile.postgres!==expected.postgres||selection.profile.parallel!==expected.parallel)throw Error('Conserva el perfil autorizado del proyecto');}
    d.assertOwned();await d.assertIdle(projectId,selection?.profile);
    const {status,bootstrap}=await d.lifecycle.issueRecovery(prior,current.planner,current.version);
    return deliver(status,bootstrap,'Reanuda el workspace ACC v8.1 mediante resume_unified_execution_v81 con launchId '+status.launchId+' y bootstrap '+bootstrap+'. Esta herramienta vincula, recupera el plan previamente aprobado y solicita el inicio/reconciliación en una sola llamada. No abras otro workspace, no generes otro plan ni llames start_unified_execution_v81 por separado. Si execution.phase es DISPATCH_PENDING, termina el turno: el panel enviará un mensaje de desarrollo independiente con un código de actividad de un solo uso. Usa get_unified_next_activity_v81 con ese código en planningKey; solo READY autoriza el desarrollo. No solicites otra actividad ni escribas antes de ese mensaje. Si RECONCILING, no hagas otro commit; ACC comprueba el existente. Conserva planningKey exclusivamente para argumentos de futuras herramientas MCP; nunca la muestres al usuario. No reintentes un inicio ambiguo. Respeta las confirmaciones del host.',selection);
   }
   await d.assertIdle(projectId,selection?.profile);
   const prepared=await d.prepare(project,current.integrations);
   if(prepared.context.projectId!==projectId||prepared.context.edtSha!==project.source.sha256)throw Error('Contexto no corresponde al proyecto');
   if(d.execution&&selection?.profile.agent==='DESKTOP'&&requiresVisualGate(prepared.context.repository.paths))throw Error('El prototipo Pixel Perfect requiere Claude Code local');
   const scope=deriveUnifiedScope(prepared.context,selection?.profile.postgres===true);
   d.assertOwned();await d.assertIdle(projectId,selection?.profile);
   const {status,bootstrap}=await d.lifecycle.issue(prepared,scope,current.version,!!d.execution,selection?.profile);
   const prompt='Vincula el workspace ACC v8.1 mediante open_project_workspace_v81 con launchId '+status.launchId+' y bootstrap '+bootstrap+'. Recupera el contexto mediante get_unified_plan_context_v81 usando planningKey devuelta. Consulta get_pstack_catalog_v83 y get_pstack_document_v83 para aplicar los principios, skills y playbooks pertinentes de Pstack Full, sin cambiar el alcance. Planifica todas las actividades según Pstack y el alcance explícito, registra una sola propuesta con submit_unified_plan_v81. dependencies contiene IDs; blockers solo impedimentos reales. '+planningSourceAuthority+' Usa el contextHash exacto y activity.id (no WBS salvo coincidencia exacta), también en dependencies. Si scope es EXTERNAL, usa mode EXTERNAL y paths [] aunque la aceptación sea humana; conserva esa aceptación. Solo AGENT declara paths exactos dentro del alcance y usa exclusivamente estos IDs de principios auditados: '+prepared.context.methodology.principles.map(p=>p.id).join(', ')+'. Cada actividad debe declarar al menos uno, sin duplicados. Si submit devuelve PREVALIDATION_REJECTED, corrige únicamente el motivo y envía una vez más con la misma planningKey; no reintentes otros errores. No muestres credenciales ni repitas vinculación automáticamente. Respeta las confirmaciones del host. '+(d.execution?'Play autoriza únicamente las actividades AGENT del plan validado en la rama aislada, con CI obligatorio. Tras PLAN_VALIDATED llama start_unified_execution_v81 con launchId y planningKey en este mismo turno. Si devuelve DISPATCH_PENDING, termina el turno de planificación; el panel enviará un mensaje de desarrollo separado con un código de un solo uso. En ese nuevo turno llama get_unified_next_activity_v81 con el código en planningKey y ejecuta únicamente si devuelve READY. No solicites otra actividad ni escribas antes de recibir ese mensaje. Cada actividad posterior solo se ejecuta cuando ACC entrega el contexto autorizado; un commit sobre el SHA indicado, archivos exactos, conserva main, CI y pruebas; no despliegues. No abras un runner histórico ni solicites una segunda aprobación rutinaria.':'Esta etapa es una vista previa de planificación: no modifiques repositorios, no ejecutes actividades ni abras un runner histórico.');
   return deliver(status,bootstrap,prompt,selection);
  }finally{issuing=false}
 }
 async function active(projectId:string){id(projectId);const s=await activeRecord();return s?.projectId===projectId?s:null}
 async function stop(projectId:string,launchId:string){
  id(projectId);id(launchId);d.assertOwned();
  const s=await d.lifecycle.get(launchId);if(s.projectId!==projectId)throw Error('Solicitud no disponible');
  d.assertOwned();
  const pending=stopping.get(launchId);if(pending)return pending;
  const task=(async()=>{
   // Revoke first. The local host drains only this launch and may persist
   // private recovery refs; no new activity can be dispatched during drain.
   const result=await (d.execution??d.lifecycle).stop(launchId);
   if(d.drainClaude&&(s.profile?.agent==='CLAUDE'||!d.globalMode&&d.dispatchClaude))await d.drainClaude(launchId);
   return result;
  })().finally(()=>{stopping.delete(launchId)});
  stopping.set(launchId,task);return task;
 }
 return {issue,active,stop};
}
