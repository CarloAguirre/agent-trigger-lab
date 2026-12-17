import {withinUnifiedScope,type UnifiedPlanningContext} from '@agent/contracts';
import {validatePlan} from '@agent/contracts/planning';

// Only fixed host-generated messages can enter logs. Do not surface arbitrary
// model text, credentials, or raw proposals. Keep the strict policy unchanged.
const reasons=new Set([
 'Propuesta no coincide con el contexto o cobertura',
 'Actividad desconocida, duplicada o con campos inválidos',
 'Clasificación incompatible con el equipo',
 'Objetivo, validación o dependencias inválidas',
 'Criterios o impedimentos inválidos',
 'Principios no auditados',
 'Alcance de archivos inválido; solo AGENT puede declarar rutas exactas',
 'Dependencias cíclicas',
 'Claude plan outside ACC scope'
]);
export function planningRejectionReason(error:unknown):string|null{
 return error instanceof Error&&reasons.has(error.message)?error.message:null;
}
export function prevalidateClaudePlan(input:UnifiedPlanningContext,proposal:unknown){
 const plan=validatePlan(input.context,proposal);
 const agents=plan.activities.filter(a=>a.mode==='AGENT');
 if(agents.length>input.scope.maxAgentActivities||agents.some(a=>!('paths' in a)||!a.paths.every(p=>withinUnifiedScope(input.scope,p))))throw Error('Claude plan outside ACC scope');
 return plan;
}
export const planningContractInstruction='Contrato ACC obligatorio: cubre exactamente todas las actividades originales, una entrada por activity.id; conserva contextHash literal. En dependencies usa exclusivamente activity.id (no WBS), sin duplicados ni ciclos. Cada objective y validation tiene entre 1 y 2000 caracteres; acceptance contiene 1 a 12 criterios de hasta 2000 caracteres cada uno; blockers contiene 0 a 12 impedimentos reales. Sé conciso, no vuelques el documento en el JSON. principles contiene únicamente IDs literales de context.methodology.principles, al menos uno, sin duplicados; el resto de Pstack orienta el trabajo pero sus nombres no son IDs autorizados. Para AGENT declara 1 a 40 rutas exactas, distintas, dentro de scope.files o scope.directories; para otros modos paths es []. Nunca declares prototipo como ruta de escritura. El rol Tech Lead es un perfil funcional, no implica por sí mismo modo HUMAN. Usa AGENT si el trabajo de desarrollo es realizable dentro del alcance autorizado. No inventes aprobaciones ni quites las reales. Solo si la descripción ORIGINAL de la EDT es exactamente ACC_VERIFY_EXISTING: build,test o ACC_VERIFY_EXISTING: build,test,visual, conserva ese texto exacto como objective y validation, y usa acceptance [npm run build, npm test] añadiendo Pixel Perfect en el segundo caso. No generes ese marcador por inferencia. Para todas las otras tareas conserva los criterios funcionales íntegros.';
