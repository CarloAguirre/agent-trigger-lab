import {createHash} from 'node:crypto';
import type {PlanningContext,PlannedActivity,ScopedPlannedActivity,ValidatedPlan} from '../dtos/planning.mjs';
import {validPaths,prototypeSourceAuthority} from './project-policy.mjs';
type Dict=Record<string,unknown>;
export const hash=(o:unknown)=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
export function fail(m:string):never{throw Error(m)}
export const exact=(o:unknown,keys:string[]):o is Dict=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export const str=(v:unknown,max=2000):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export const methodology=Object.freeze({
 repository:'CarloAguirre/pstack',commit:'d478a0dd244b72c5bbac8c98b132c373a3502375',
 principles:[
 {id:'sequence-verifiable-units',path:'skills/principle-sequence-verifiable-units/SKILL.md',rule:'Ordenar unidades pequeñas que terminen en evidencia comprobable; verificar antes de avanzar.'},
 {id:'prove-it-works',path:'skills/principle-prove-it-works/SKILL.md',rule:'Verificar el artefacto y el flujo real; compilación y CI no sustituyen aceptación funcional.'},
 {id:'boundary-discipline',path:'skills/principle-boundary-discipline/SKILL.md',rule:'Validar en límites del sistema y separar lógica de negocio de transporte.'},
 {id:'test-behavior-not-implementation',path:'skills/principle-test-behavior-not-implementation/SKILL.md',rule:'Pruebas sobre comportamiento observable y resultados esperados concretos.'},
 {id:'fix-root-causes',path:'skills/principle-fix-root-causes/SKILL.md',rule:'Reproducir, investigar causa raíz y corregirla; no silenciar síntomas.'}
 ],
 adaptation:'Selección auditada de principios; no runtime ni playbook autónomo. Sin subagentes, loops, ejecución o cambios de permisos.'
});

// The EDT describes work, never the operational GitHub binding. Keep source
// assumptions in the immutable context for audit; explain their authority
// separately rather than silently deleting real project constraints.
export const planningSourceAuthority='La EDT define actividades, entregables, dependencias, restricciones funcionales y aceptación; no configura ni valida el destino GitHub. Usa exclusivamente context.repository (repositorio, rama, SHA, workflow e inventario verificados por ACC) y el alcance autorizado. Las referencias de repositorio, SHA o URL de CI que aparezcan como datos informativos en la EDT no son una segunda configuración: su discrepancia por sí sola no constituye un blocker ni exige intervención humana. Conserva impedimentos técnicos reales, requisitos de negocio explícitos y restricciones de seguridad; nunca amplíes permisos ni cambies de repositorio. '+prototypeSourceAuthority;

export function validatePlan(context:PlanningContext,proposal:unknown):ValidatedPlan{
 if(!exact(proposal,['contextHash','activities'])||proposal.contextHash!==context.contextHash||!Array.isArray(proposal.activities)||proposal.activities.length!==context.activities.length)fail('Propuesta no coincide con el contexto o cobertura');
 const source=new Map(context.activities.map(a=>[a.id,a])),nodes=new Map<string,PlannedActivity|ScopedPlannedActivity>(),allowed=new Set(methodology.principles.map(p=>p.id));
 for(const raw of proposal.activities as unknown[]){
  if(!exact(raw,context.schema===2?['id','mode','objective','dependencies','acceptance','validation','blockers','principles','paths']:['id','mode','objective','dependencies','acceptance','validation','blockers','principles'])||typeof raw.id!=='string'||!source.has(raw.id)||nodes.has(raw.id))fail('Actividad desconocida, duplicada o con campos inválidos');
  const a=raw,id=raw.id,original=source.get(id)!;
  if(typeof a.mode!=='string'||!['AGENT','MIXED','HUMAN','EXTERNAL'].includes(a.mode)||(original.scope==='EXTERNAL')!==(a.mode==='EXTERNAL'))fail('Clasificación incompatible con el equipo');
  if(!str(a.objective)||!str(a.validation)||!Array.isArray(a.dependencies)||a.dependencies.length>100||new Set(a.dependencies).size!==a.dependencies.length||a.dependencies.some(d=>typeof d!=='string'||d===id||!source.has(d)))fail('Objetivo, validación o dependencias inválidas');
  if(!Array.isArray(a.acceptance)||!a.acceptance.length||a.acceptance.length>12||a.acceptance.some(x=>!str(x))||!Array.isArray(a.blockers)||a.blockers.length>12||a.blockers.some(x=>!str(x)))fail('Criterios o impedimentos inválidos');
  if(!Array.isArray(a.principles)||!a.principles.length||a.principles.some(x=>typeof x!=='string'||!allowed.has(x))||new Set(a.principles).size!==a.principles.length)fail('Principios no auditados');
  if(context.schema===2&&(a.mode==='AGENT'?!validPaths(a.paths):!Array.isArray(a.paths)||a.paths.length!==0))fail('Alcance de archivos inválido; solo AGENT puede declarar rutas exactas');
  // Keep the original object and property order for the historical digest.
  nodes.set(id,a as unknown as PlannedActivity|ScopedPlannedActivity);
 }
 const done=new Set<string>(),order:string[]=[];
 while(done.size<nodes.size){
  const ready=[...nodes.values()].filter(a=>!done.has(a.id)&&a.dependencies.every(d=>done.has(d)));
  if(!ready.length)fail('Dependencias cíclicas');
  for(const a of ready){done.add(a.id);order.push(a.id)}
 }
 return {activities:order.map(id=>nodes.get(id)!),order,proposalHash:hash(proposal)};
}
