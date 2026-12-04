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
export function nextTask(project,plan,done){
 const ids=new Set(done.map(x=>x.activityId));
 const remaining=plan.activities.filter(a=>!ids.has(a.id));
 if(!remaining.length)return {phase:'PROJECT_COMPLETED'};
 const a=remaining.find(a=>a.dependencies.every(d=>ids.has(d)));
 if(!a)return {phase:'HUMAN_REQUIRED',message:'No hay actividad con dependencias satisfechas.'};
 const original=project.activities.find(x=>x.id===a.id);
 if(!original)return {phase:'BLOCKED',message:'Actividad no encontrada'};
 const task={...a,wbs:original.wbs,title:original.title,description:original.description};
 if(a.mode!=='AGENT'||original.scope!=='DEVELOPMENT'||a.blockers.length)return {phase:'HUMAN_REQUIRED',task,message:'Requiere intervención o aceptación de otro equipo.'};
 if(!stages[task.wbs])return {phase:'BLOCKED',task,message:'Actividad fuera del alcance del piloto'};
 return {phase:'NEXT_READY',task};
}
