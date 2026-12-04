'use strict';
const projectState={items:[],selected:null,detail:null,filter:'development',query:'',tab:'roadmap',loaded:false,busy:false,expanded:new Set()};
const hh=n=>Number(n).toLocaleString('es-CL',{maximumFractionDigits:2});
const projectActive=()=>state.view==='projects'&&!state.selected;
async function loadProjects(){
 try{const r=await api('projects');projectState.items=r.projects;projectState.loaded=true;if(projectState.selected)projectState.detail=await api('projects/'+projectState.selected);if(projectActive())render()}
 catch(e){note(e.message,true)}
}
async function openProject(id){
 try{const p=await api('projects/'+id);if(!projectActive())return;Object.assign(projectState,{selected:id,detail:p,tab:'roadmap',filter:'development',query:'',expanded:new Set([p.stages.find(s=>p.activities.some(a=>a.stage===s.code&&a.scope==='DEVELOPMENT'))?.code])});render()}
 catch(e){note(e.message,true)}
}
function openProjectImport(){
 modal('Nuevo proyecto','<p class="muted">Importa la EDT desde tu equipo. Se conserva una copia normalizada local, sin enviar documentos a GitHub ni a ChatGPT.</p>'+field('project-name','Nombre del proyecto','Ej. Prueba fina')+'<label class="field">Archivo EDT (.xlsx)<input id="edt-file" type="file" accept=".xlsx"></label><div class="callout">Se importan EDT_Detalle, Tramos, Supuestos y Roadmap_Semanal. Máximo 8 MB. Las actividades de otros equipos se conservan como alcance externo.</div>','Importar EDT',async()=>{
 if(projectState.busy)return;
 const name=$('project-name').value.trim(),file=$('edt-file').files[0];if(!name||!file||!file.name.toLowerCase().endsWith('.xlsx')||file.size>8*1024*1024)throw Error('Indica nombre y un archivo XLSX de hasta 8 MB');
 projectState.busy=true;$('confirm-modal').disabled=true;note('Importando EDT local…');
 try{
 const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 const result=await api('projects/import','POST',{name,filename:file.name,base64:btoa(binary)});$('modal').close();note('EDT importada correctamente. Revisa el roadmap de origen.');
 state.view='projects';state.selected=null;await loadProjects();await openProject(result.project.id);
 }catch(e){note(e.message,true);if($('confirm-modal'))$('confirm-modal').disabled=false}
 finally{projectState.busy=false}
 });
}
function projectList(){
 const items=projectState.items;
 return head('Proyectos','Organiza repositorios y planificación técnica a partir de una EDT.','<button class="primary" data-project-action="new">+ Nuevo proyecto</button>')+'<div class="metrics">'+metric('Proyectos',items.length,'Workspace local')+metric('Actividades de desarrollo',items.reduce((n,p)=>n+p.metrics.development,0),'Importadas, no ejecutadas')+metric('Otros equipos',items.reduce((n,p)=>n+p.metrics.external,0),'Alcance externo')+metric('En ejecución',0,'Runner pendiente')+'</div>'+panel('Workspace de proyectos',items.length?'<div class="project-grid">'+items.map(p=>'<article class="project-card"><div class="actions"><span class="project-icon">▱</span><span class="badge">EDT importada</span></div><button class="task-link project-title" data-project-id="'+esc(p.id)+'">'+esc(p.name)+'</button><p class="muted">'+esc(p.source.filename)+'</p><div class="project-card-stats"><span><strong>'+esc(p.metrics.development)+'</strong> desarrollo</span><span><strong>'+hh(p.metrics.developmentHours)+'</strong> HH</span><span><strong>'+esc(p.metrics.weeks||'—')+'</strong> semanas</span></div><button class="secondary" data-project-id="'+esc(p.id)+'">Abrir proyecto ↗</button></article>').join('')+'</div>':empty('Tu workspace está listo','Importa un EDT para crear el primer proyecto.'));
}
function sourceActivity(a){
 return '<div class="activity-row"><div><code>'+esc(a.wbs)+'</code><span class="activity-row-id">Fila '+esc(a.row)+'</span></div><div><strong>'+esc(a.title)+'</strong><small>'+esc([a.module,a.submodule].filter(Boolean).join(' / '))+'</small></div><div><span>'+esc(a.role)+'</span><small>'+esc(a.team)+'</small></div><div class="activity-hours">'+hh(a.hours)+' HH</div><button class="quiet" data-activity="'+esc(a.id)+'" aria-label="Ver detalle de actividad">↗</button></div>';
}
function roadmap(p){
 const q=projectState.query.toLowerCase();const filtered=p.activities.filter(a=>(projectState.filter==='all'||(projectState.filter==='development'?a.scope==='DEVELOPMENT':a.scope==='EXTERNAL'))&&[a.wbs,a.title,a.role,a.description,a.module].join(' ').toLowerCase().includes(q));
 const controls='<div class="project-filters"><div class="actions">'+[['development','Desarrollo'],['external','Otros equipos'],['all','Todas']].map(([k,v])=>'<button class="'+(projectState.filter===k?'primary':'secondary')+'" data-project-filter="'+k+'">'+v+'</button>').join('')+'</div><input id="activity-search" class="search" placeholder="Buscar WBS, actividad o perfil…" value="'+esc(projectState.query)+'"></div>';
 const stages=p.stages.map(s=>{const a=filtered.filter(x=>x.stage===s.code);if(!a.length)return '';const open=projectState.expanded.has(s.code);return '<section class="panel stage-panel"><button class="stage-toggle" data-stage="'+esc(s.code)+'"><span class="stage-chevron">'+(open?'⌄':'›')+'</span><span><strong>'+esc(s.title||s.code)+'</strong><small>'+esc(s.code)+' · '+(s.start===null?'Sin semana declarada':'S'+String(s.start).padStart(2,'0')+'–S'+String(s.end).padStart(2,'0'))+'</small></span><span class="stage-stats">'+a.length+' actividades · '+hh(a.reduce((n,x)=>n+x.hours,0))+' HH</span></button>'+(open?'<div class="activity-list">'+a.map(sourceActivity).join('')+'</div>':'')+'</section>'}).join('');
 return '<div class="callout">Roadmap de origen · secuencia por tramos y filas del EDT. Las dependencias entre actividades todavía no están inferidas. Ninguna actividad se ha despachado.</div>'+controls+'<p class="muted result-count">'+filtered.length+' de '+p.activities.length+' actividades</p>'+(stages||empty('Sin actividades coincidentes','Cambia el filtro o la búsqueda.'));
}
function projectDetail(p){
 const m=projectState.items.find(x=>x.id===p.id)?.metrics;const dev=p.activities.filter(a=>a.scope==='DEVELOPMENT');
 const metrics=m||{activities:p.activities.length,development:dev.length,external:p.activities.length-dev.length,developmentHours:dev.reduce((n,a)=>n+a.hours,0),weeks:Math.max(0,...p.stages.map(s=>s.end||0))};
 const tabs='<div class="tabs">'+[['roadmap','Roadmap'],['assumptions','Supuestos'],['weekly','Carga semanal'],['connections','Integraciones']].map(([k,v])=>'<button data-project-tab="'+k+'" class="'+(projectState.tab===k?'active':'')+'">'+v+'</button>').join('')+'</div>';
 let body='';
 if(projectState.tab==='roadmap')body=roadmap(p);
 if(projectState.tab==='assumptions')body=panel('Supuestos y exclusiones',p.assumptions.length?wrap(p.assumptions.map(a=>'<div class="assumption"><strong>'+esc(a.type)+'</strong><small>'+esc(a.source)+'</small><p>'+esc(a.condition)+'</p></div>').join('')):empty('Sin supuestos importados','La hoja no está presente o no tiene el formato esperado.'));
 if(projectState.tab==='weekly')body=panel('Carga semanal de Desarrollo',p.weekly.length?'<div class="table-wrap"><table><thead><tr><th>Semana</th><th>HH Desarrollo</th><th>Fases activas</th></tr></thead><tbody>'+p.weekly.map(w=>'<tr><td>'+esc(w.week)+'</td><td>'+hh(w.development)+'</td><td>'+esc(w.phases)+'</td></tr>').join('')+'</tbody></table></div>':empty('Sin carga semanal','No hay planificación semanal reconocida.'));
 if(projectState.tab==='connections')body=panel('Conexiones del proyecto',wrap([['GitHub','Pendiente de vinculación'],['ChatGPT Web','Abrir conversación y configurar MCP en v6.5'],['Pstack','Pendiente de integración en v6.6'],['Google Drive','Fuera de alcance inicial']].map(([a,b])=>'<div class="integration-row"><strong>'+esc(a)+'</strong><span class="muted">'+esc(b)+'</span></div>').join('')));
 return '<button class="quiet back-link" data-project-action="back">← Proyectos</button>'+head(p.name,'EDT importada · '+p.source.filename,'<div class="actions"><span class="badge">Plan de origen</span><button class="secondary" disabled title="Runner pendiente">■ Stop</button><button class="primary" disabled title="Requiere planificación y conexión">▶ Play</button></div>')+'<div class="metrics">'+metric('Desarrollo',metrics.development,'Actividades importadas')+metric('Otros equipos',metrics.external,'Alcance externo')+metric('HH Desarrollo',hh(metrics.developmentHours),'Estimación original')+metric('Horizonte',metrics.weeks?metrics.weeks+' sem.':'—','Referencial')+'</div>'+tabs+'<div class="project-detail">'+body+'</div>'+panel('Origen y validación',wrap(kv([['Archivo',esc(p.source.filename)],['Hoja',esc(p.source.sheet)],['Cabecera',esc(p.source.headerRow)],['SHA-256','<code>'+esc(p.source.sha256)+'</code>'],['Avisos',esc(p.warnings.length)]] )+p.warnings.map(w=>'<p class="warn">'+esc(w)+'</p>').join('')));
}
function renderProjects(){
 $('breadcrumb').textContent=projectState.detail?projectState.detail.name:'Proyectos';
 $('content').innerHTML=projectState.detail?projectDetail(projectState.detail):projectList();
 if(!projectState.loaded&&!projectState.busy){projectState.busy=true;loadProjects().finally(()=>projectState.busy=false)}
}
$('content').addEventListener('click',e=>{
 if(!projectActive())return;const b=e.target.closest('button');if(!b)return;
 if(b.dataset.projectAction==='new')openProjectImport();
 if(b.dataset.projectAction==='back'){projectState.selected=null;projectState.detail=null;render()}
 if(b.dataset.projectId)openProject(b.dataset.projectId);
 if(b.dataset.projectTab){projectState.tab=b.dataset.projectTab;render()}
 if(b.dataset.projectFilter){projectState.filter=b.dataset.projectFilter;render()}
 if(b.dataset.stage){const c=b.dataset.stage;projectState.expanded.has(c)?projectState.expanded.delete(c):projectState.expanded.add(c);render()}
 if(b.dataset.activity){const a=projectState.detail?.activities.find(x=>x.id===b.dataset.activity);if(a)modal(a.wbs+' · '+a.title,kv([['Perfil',esc(a.role)],['Equipo',esc(a.team)],['HH base',hh(a.hours)],['HH perfil',hh(a.roleHours)],['Origen','EDT_Detalle · fila '+esc(a.row)],['Fuente',esc(a.source)],['Estado','Importada · sin planificación técnica']])+'<div class="callout"><strong>Descripción específica</strong><p>'+esc(a.description)+'</p></div>','Cerrar',()=>$('modal').close())}
});
$('content').addEventListener('input',e=>{if(projectActive()&&e.target.id==='activity-search'){const pos=e.target.selectionStart;projectState.query=e.target.value;render();$('activity-search')?.focus();$('activity-search')?.setSelectionRange(pos,pos)}});
