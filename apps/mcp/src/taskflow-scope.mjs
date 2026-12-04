// Fixed synthetic pilot boundaries. Never derived from arbitrary model output.
export const stages=Object.freeze({
 'T01.001':{required:['packages/contracts/src/index.ts'],optional:[],instruction:'Exportar Task y CreateTaskDto; preservar HealthResponse. Documentar trim y máximo 120.'},
 'T02.001':{required:['apps/api/src/app.ts','apps/api/test/tasks-create.test.mjs'],optional:['apps/api/src/tasks.ts'],instruction:'GET /api/tasks y POST /api/tasks, memoria por instancia, ID único, title trim no vacío máximo 120, completed false, HTTP 200/201/400. Agregar pruebas HTTP de listado, creación y entradas inválidas en tasks-create.test.mjs.'},
 'T02.002':{required:['apps/api/src/app.ts','apps/api/test/tasks-complete.test.mjs'],optional:['apps/api/src/tasks.ts'],instruction:'PATCH /api/tasks/:id con completed booleano; 200/400/404. Conservar listado y creación; agregar pruebas HTTP en tasks-complete.test.mjs.'},
 'T02.003':{required:['apps/web/src/App.tsx','apps/web/src/api/tasks.ts'],optional:['apps/web/src/tasks.css','apps/web/src/Tasks.tsx'],instruction:'Interfaz React con API real: listar, crear, cambiar estado; carga, error, vacío, accesibilidad y responsive. Mantener el contrato existente. Validación visual queda para QA.'},
 'T03.001':{required:['apps/api/test/tasks-regression.test.mjs'],optional:[],instruction:'Agregar pruebas de comportamiento que cubran flujo completo, límites, errores y salud. No modificar pruebas existentes ni CI.'}
});
export function allowedChanges(wbs,files){
 const rule=stages[wbs];if(!rule||!Array.isArray(files)||!files.length||files.length>rule.required.length+rule.optional.length)return false;
 const paths=files.map(f=>f.filename);if(new Set(paths).size!==paths.length||!rule.required.every(p=>paths.includes(p)))return false;
 return files.every(f=>[...rule.required,...rule.optional].includes(f.filename)&&['added','modified'].includes(f.status)&&(!f.filename.startsWith('apps/api/test/')||f.status==='added'));
}
// Legacy pilot plan: this exact duplicate prerequisite refers to technical
// contract acceptance, not to an external approval. Keep every other blocker.
export function reviewableBlockers(project,plan,done=[]){
 const completed=new Set(done.map(x=>x.activityId));
 return plan.activities.flatMap(a=>{
  const original=project.activities.find(x=>x.id===a.id);
  if(completed.has(a.id)||a.mode!=='AGENT'||original?.scope!=='DEVELOPMENT'||!Object.hasOwn(stages,original.wbs)||!a.dependencies.length)return [];
  const dependencies=a.dependencies.map(id=>project.activities.find(x=>x.id===id));
  if(dependencies.some(x=>!x||x.scope!=='DEVELOPMENT'||!Object.hasOwn(stages,x.wbs)))return [];
  return a.blockers.map((text,index)=>({activityId:a.id,index,text,wbs:original.wbs,title:original.title,dependencies:a.dependencies.slice(),dependencyLabels:dependencies.map(x=>x.wbs+' · '+x.title)}));
 });
}
export function validateDependencyReview(project,plan,done,selections){
 if(!Array.isArray(selections)||!selections.length||selections.length>72)throw Error('Selecciona condiciones técnicas concretas.');
 const candidates=reviewableBlockers(project,plan,done),seen=new Set();
 return selections.map(x=>{
  if(!x||Object.keys(x).length!==3||typeof x.activityId!=='string'||!Number.isSafeInteger(x.index)||typeof x.text!=='string')throw Error('Clasificación inválida');
  const key=x.activityId+':'+x.index,c=candidates.find(c=>c.activityId===x.activityId&&c.index===x.index&&c.text===x.text);
  if(!c||seen.has(key))throw Error('Condición no disponible o plan modificado');
  seen.add(key);return {activityId:c.activityId,index:c.index,text:c.text,dependencies:c.dependencies};
 });
}
export function resolvePilotBlockers(project,a,done,review=[]){
 const original=project.activities.find(x=>x.id===a.id);
 const dep=project.activities.find(x=>x.wbs==='T01.001'&&x.scope==='DEVELOPMENT');
 const evidence=dep&&done.find(x=>x.activityId===dep.id&&x.wbs===dep.wbs&&x.conclusion==='success'&&x.contractVerified===true&&/^[a-f0-9]{40}$/.test(x.commit||'')&&/^\d+$/.test(x.runId||''));
 const duplicate='contratos t01.001 deben estar aceptados antes de comenzar';
 const resolved=[],unresolved=[];
 for(const [index,blocker] of a.blockers.entries()){
  const decision=review.find(r=>r.activityId===a.id&&r.index===index&&r.text===blocker&&JSON.stringify(r.dependencies)===JSON.stringify(a.dependencies));
  const proofs=decision?.dependencies.map(id=>{const dep=project.activities.find(x=>x.id===id);return dep?.scope==='DEVELOPMENT'&&Object.hasOwn(stages,dep.wbs)&&done.find(x=>x.activityId===id&&x.wbs===dep.wbs&&x.conclusion==='success'&&x.contractVerified===true&&/^[a-f0-9]{40}$/.test(x.commit||'')&&/^\d+$/.test(x.runId||''))});
  if(original?.scope==='DEVELOPMENT'&&a.mode==='AGENT'&&proofs?.length&&proofs.every(Boolean)){resolved.push({text:blocker,dependency:proofs.at(-1).activityId,commit:proofs.at(-1).commit,runId:proofs.at(-1).runId,evidence:proofs.map(p=>({activityId:p.activityId,commit:p.commit,runId:p.runId}))});continue}
  if(original?.wbs==='T02.001'&&original.scope==='DEVELOPMENT'&&a.mode==='AGENT'&&dep&&a.dependencies.includes(dep.id)&&evidence&&blocker.trim().toLowerCase().replace(/\.$/,'')===duplicate){
   resolved.push({text:blocker,dependency:dep.id,commit:evidence.commit,runId:evidence.runId});
  }else unresolved.push(blocker);
 }
 return {unresolved,resolved};
}
export function nextTask(project,plan,done,review=[]){
 const ids=new Set(done.map(x=>x.activityId));
 const remaining=plan.activities.filter(a=>!ids.has(a.id));
 if(!remaining.length)return {phase:'PROJECT_COMPLETED'};
 const a=remaining.find(a=>a.dependencies.every(d=>ids.has(d)));
 if(!a)return {phase:'HUMAN_REQUIRED',message:'No hay actividad con dependencias satisfechas.'};
 const original=project.activities.find(x=>x.id===a.id);
 if(!original)return {phase:'BLOCKED',message:'Actividad no encontrada'};
 const {resolved,unresolved}=resolvePilotBlockers(project,a,done,review);
 const task={...a,blockers:unresolved,resolvedBlockers:resolved,wbs:original.wbs,title:original.title,description:original.description};
 if(a.mode!=='AGENT'||original.scope!=='DEVELOPMENT'||unresolved.length)return {phase:'HUMAN_REQUIRED',task,message:unresolved.length?'Impedimentos pendientes: '+unresolved.join(' · ').slice(0,350):'Requiere intervención o aceptación de otro equipo.'};
 if(!stages[task.wbs])return {phase:'BLOCKED',task,message:'Actividad fuera del alcance del piloto'};
 return {phase:'NEXT_READY',task};
}
