import {canPrepareUnifiedLaunch,unifiedId,type UnifiedLaunchStatus,type ProjectDetail,type Integrations,type PlannerState} from '@agent/contracts';
import {deriveUnifiedScope} from '../domain/unified-launch-policy.js';
import type {createUnifiedLaunchLifecycle,UnifiedLaunchRecord} from './unified-launch-lifecycle.js';
type Lifecycle=ReturnType<typeof createUnifiedLaunchLifecycle>;
interface Dependencies{
 lifecycle:Lifecycle;
 active():Promise<UnifiedLaunchRecord|null>;
 project(id:string):Promise<ProjectDetail>;
 current(id:string):Promise<{version:number;integrations:Integrations;planner:PlannerState|null}>;
 prepare(project:ProjectDetail,config:Integrations):Promise<PlannerState>;
 assertIdle(id:string):Promise<void>;
 assertOwned():void;
}
export interface UnifiedLocalPort{
 issue(projectId:string):Promise<{status:UnifiedLaunchStatus;prompt:string}>;
 active(projectId:string):Promise<UnifiedLaunchStatus|null>;
 stop(projectId:string,launchId:string):Promise<UnifiedLaunchStatus>;
}
// Current milestone: planning preview only. No approval, GitHub mutation or
// dispatch is reachable from this service. The store enforces the atomic
// current-project fence even if config changes during the GitHub reads.
export function createUnifiedLocalService(d:Dependencies):UnifiedLocalPort{
 let issuing=false;
 function id(value:string){if(!unifiedId(value))throw Error('Proyecto inválido')}
 async function activeRecord(){
  d.assertOwned();const record=await d.active();if(!record)return null;
  const s=await d.lifecycle.expire(record.grant.id);
  return s.phase==='EXPIRED'||s.phase==='STOPPED'?null:s;
 }
 async function issue(projectId:string){
  id(projectId);
  if(issuing)throw Error('Ya se está preparando una solicitud');
  issuing=true;
  try{
   d.assertOwned();
   if(await activeRecord())throw Error('Existe una autorización activa');
   const project=await d.project(projectId),current=await d.current(projectId);
   if(!canPrepareUnifiedLaunch(current.planner))throw Error('El proyecto ya tiene un plan; no se reemplaza automáticamente');
   await d.assertIdle(projectId);
   const prepared=await d.prepare(project,current.integrations);
   if(prepared.context.projectId!==projectId||prepared.context.edtSha!==project.source.sha256)throw Error('Contexto no corresponde al proyecto');
   const scope=deriveUnifiedScope(prepared.context);
   d.assertOwned();await d.assertIdle(projectId);
   const {status,bootstrap}=await d.lifecycle.issue(prepared,scope,current.version);
   const prompt='Vincula el workspace ACC v8.1 mediante open_project_workspace_v81 con launchId '+status.launchId+' y bootstrap '+bootstrap+'. Recupera el contexto mediante get_unified_plan_context_v81 usando planningKey devuelta. Planifica todas las actividades según Pstack y el alcance explícito, registra una sola propuesta con submit_unified_plan_v81. dependencies contiene IDs; blockers solo impedimentos reales. Usa el contextHash exacto y activity.id (no WBS salvo coincidencia exacta), también en dependencies. Si scope es EXTERNAL, usa mode EXTERNAL y paths [] aunque la aceptación sea humana; conserva esa aceptación. Solo AGENT declara paths exactos dentro del alcance y usa IDs de principios auditados. Si submit devuelve PREVALIDATION_REJECTED, corrige únicamente el motivo y envía una vez más con la misma planningKey; no reintentes otros errores. Esta etapa es una vista previa de planificación: no modifiques repositorios, no ejecutes actividades ni abras un runner histórico. No muestres credenciales ni repitas vinculación automáticamente. Respeta las confirmaciones del host.';
   return {status,prompt};
  }finally{issuing=false}
 }
 async function active(projectId:string){id(projectId);const s=await activeRecord();return s?.projectId===projectId?s:null}
 async function stop(projectId:string,launchId:string){
  id(projectId);id(launchId);d.assertOwned();
  const s=await d.lifecycle.get(launchId);if(s.projectId!==projectId)throw Error('Solicitud no disponible');
  d.assertOwned();return d.lifecycle.stop(launchId);
 }
 return {issue,active,stop};
}
