'use strict';
const $=id=>document.getElementById(id);
const token=location.hash.slice(1)||sessionStorage.getItem('agent-control-session')||'';
if(/^[a-f0-9]{64}$/.test(token)){sessionStorage.setItem('agent-control-session',token);history.replaceState(null,'',location.pathname);}
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>x?new Date(x).toLocaleString('es-CL'):'—';
const short=x=>x?x.slice(0,7):'—';
const state={tasks:[],busy:[],view:'overview',selected:null,detail:null,tab:'summary',filter:'',pending:false};
const names={projects:'Proyectos',overview:'Resumen',tasks:'Tareas',approvals:'Aprobaciones',runs:'Ejecuciones QA',audit:'Auditoría'};
const phases={WAITING_CI:'Esperando CI',FAILURE_DETECTED:'Fallo detectado',ANALYSIS_REQUESTED:'Análisis solicitado',AWAITING_APPROVAL:'Por aprobar',APPLYING:'Aplicando',PATCH_APPLIED:'Parche publicado',VERIFYING:'Verificando',COMPLETED:'Completada',STOPPED:'Detenida'};
const tone=p=>p==='COMPLETED'?'good':p==='STOPPED'||p==='FAILURE_DETECTED'?'bad':p==='AWAITING_APPROVAL'?'warn':['APPLYING','VERIFYING','ANALYSIS_REQUESTED','PATCH_APPLIED'].includes(p)?'info':'';
const badge=p=>'<span class="badge '+tone(p)+'" title="'+esc(p)+'">'+esc(phases[p]||p)+'</span>';
const linkRun=id=>/^[1-9][0-9]{0,19}$/.test(id||'')?'<a target="_blank" rel="noopener noreferrer" href="https://github.com/CarloAguirre/agent-trigger-lab/actions/runs/'+id+'">'+id+' ↗</a>':'—';
const linkCommit=x=>/^[a-f0-9]{40}$/.test(x||'')?'<a target="_blank" rel="noopener noreferrer" href="https://github.com/CarloAguirre/agent-trigger-lab/commit/'+x+'"><code>'+short(x)+'</code> ↗</a>':'—';
const button=(text,action,cls='secondary',disabled=false)=>'<button class="'+cls+'" data-action="'+action+'"'+(disabled?' disabled':'')+'>'+esc(text)+'</button>';
const empty=(title,desc)=>'<div class="empty"><strong>'+esc(title)+'</strong>'+esc(desc)+'</div>';
const panel=(title,body,extra='')=>'<section class="panel"><div class="panel-head"><h2>'+esc(title)+'</h2>'+extra+'</div>'+body+'</section>';
const wrap=html=>'<div class="panel-body">'+html+'</div>';
const head=(title,sub,extra='')=>'<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div>'+extra+'</div>';
const kv=rows=>'<dl class="kv">'+rows.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+v+'</dd>').join('')+'</dl>';
const metric=(label,value,caption,cls='')=>'<div class="metric"><label>'+esc(label)+'</label><strong class="'+cls+'">'+esc(value)+'</strong><small>'+esc(caption)+'</small></div>';
const last=t=>t.audit?.at(-1)?.at;
function note(message,error=false){$('notice').hidden=false;$('notice').textContent=message;$('notice').className=error?'error':''}
async function api(path,method='GET',data){
 const r=await fetch('/api/'+path,{method,headers:{Authorization:'Bearer '+token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const out=await r.json();if(!r.ok)throw Error(out.error||'HTTP '+r.status);return out;
}
function connected(ok){$('connection-dot').className='dot'+(ok?'':' error');$('connection-text').textContent=ok?'Panel local conectado':'Sesión no disponible'}
async function refresh(){
 try{
 const r=await api('tasks');state.tasks=r.tasks;state.busy=r.busy;connected(true);
 if(state.selected)state.detail=await api('tasks/'+state.selected);
 $('task-count').textContent=String(state.tasks.length);render();
 }catch(e){connected(false);note(e.message+' · Abre la URL privada impresa por npm run control.',true)}
}
function taskTable(tasks){
 if(!tasks.length)return empty('No hay tareas en esta vista','Crea una tarea de laboratorio o actualiza el estado.');
 return '<div class="table-wrap"><table><thead><tr><th>Tarea / objetivo</th><th>Estado</th><th>Rama</th><th>QA</th><th>Último cambio</th></tr></thead><tbody>'+tasks.map(t=>'<tr><td><button class="task-link" data-task="'+esc(t.task.id)+'">'+esc(t.task.id)+'</button><span class="muted">'+esc((t.objective||'').slice(0,65))+'</span></td><td>'+badge(t.phase)+'</td><td><code>'+esc(t.task.branch)+'</code></td><td>'+esc(t.verification?t.verification.pass+'/'+t.verification.tests:t.failure?t.failure.pass+'/'+t.failure.tests:'—')+'</td><td>'+esc(fmt(last(t)))+'</td></tr>').join('')+'</tbody></table></div>';
}
function timeline(audit){
 if(!audit?.length)return empty('Sin historial detallado','Los registros de v6.1 no contienen esta auditoría.');
 return '<div class="timeline">'+audit.map((a,i)=>'<div class="event"><strong>'+esc(phases[a.to]||a.to)+'</strong><small>'+esc(fmt(a.at))+(i?' · +'+((Date.parse(a.at)-Date.parse(audit[i-1].at))/1000).toFixed(1)+' s':'')+'</small><div><code>'+esc(a.to)+'</code></div></div>').join('')+'</div>';
}
function qa(t){
 const run=r=>r?'<div class="panel-body"><div class="actions"><strong class="'+(r.fail?'bad':'good')+'">'+esc(r.pass)+' / '+esc(r.tests)+' PASS</strong>'+linkRun(r.runId)+'</div><progress max="'+Number(r.tests)+'" value="'+Number(r.pass)+'" aria-label="Pruebas aprobadas"></progress><div class="muted">'+esc(r.fail)+' fallos · '+linkCommit(r.sha)+'</div></div>':empty('Sin ejecución','Todavía no hay evidencia para esta etapa.');
 const rows=t.failure?.rows||[];
 return panel('Pipeline inicial',run(t.failure))+panel('Pipeline de verificación',run(t.verification))+panel('Criterios de aceptación',rows.length?'<div class="table-wrap"><table><thead><tr><th>Caso</th><th>Entrada</th><th>Esperado</th><th>Antes</th><th>Después</th></tr></thead><tbody>'+rows.map(r=>{const v=t.verification?.rows?.find(x=>x.name===r.name);return '<tr><td><code>'+esc(r.name)+'</code></td><td>'+esc(r.input??r.subtotal)+'</td><td>'+esc(r.expected)+'</td><td class="'+(r.actual===r.expected?'good':'bad')+'">'+esc(r.actual)+'</td><td class="'+(v&&v.actual===r.expected?'good':'')+'">'+esc(v?.actual)+'</td></tr>'}).join('')+'</tbody></table></div>':empty('Sin casos','Recupera la evidencia primero.'));
}
function changes(t){
 const p=t.proposal;
 if(!p)return panel('Propuesta de cambios',empty('Sin propuesta registrada','La propuesta se registra manualmente después del análisis.'));
 return panel('Revisión de archivos',wrap(p.changes.map(c=>'<div class="diff"><div class="diff-head"><strong>'+esc(c.path)+'</strong><div class="muted"><code>'+esc(c.beforeSha)+' → '+esc(c.afterSha)+'</code></div></div><div class="diff-grid"><div class="diff-side before"><div class="diff-label">ANTES · fuente original</div><pre>'+esc(t.sources?.[c.path]?.content)+'</pre></div><div class="diff-side after"><div class="diff-label">DESPUÉS · propuesta</div><pre>'+esc(c.content)+'</pre></div></div></div>').join('')+'<div class="callout">Digest de la propuesta<br><code>'+esc(p.hash)+'</code></div>'));
}
function context(t){return JSON.stringify({task:{...t.task,objective:t.objective,cases:t.criteria},failure:t.failure,sources:t.sources},null,2)}
function detail(t){
 const task=t.task,p=t.phase,locked=state.pending||state.busy.includes(task.id)||task.id==='legacy-v61';
 let action='';
 if(p==='WAITING_CI')action=button('Recuperar evidencia','collect','primary',locked);
 if(p==='FAILURE_DETECTED')action=button('Construir contexto','context','primary',locked);
 if(p==='ANALYSIS_REQUESTED')action=button('Copiar contexto','copy-context','secondary',locked)+button('Registrar propuesta','propose','primary',locked);
 if(p==='AWAITING_APPROVAL')action=button('Revisar y autorizar','approve','primary',locked);
 if(['PATCH_APPLIED','VERIFYING'].includes(p))action=button('Verificar CI','verify','primary',locked);
 let body;
 if(state.tab==='changes')body=changes(t);
 else if(state.tab==='qa'||state.tab==='evidence')body=qa(t);
 else if(state.tab==='audit')body=panel('Historial de transiciones',wrap(timeline(t.audit)));
 else body='<div class="metrics">'+metric('Archivos',task.paths?.length||0,'Alcance autorizado')+metric('Pruebas',t.verification?.tests??t.failure?.tests??'—','Total CI')+metric('Fallos',t.verification?.fail??t.failure?.fail??'—','Último resultado',t.verification?'good':'')+metric('Estado QA',t.verification?'PASS':t.failure?'FAIL':'—','Evidencia',t.verification?'good':t.failure?'bad':'')+'</div>'+panel('Objetivo de la tarea',wrap('<p>'+esc(t.objective)+'</p>'))+panel('Progreso reciente',wrap(timeline(t.audit?.slice(-4))));
 return head(task.id,t.objective||'Detalle de tarea',badge(p))+'<div class="tabs">'+[['summary','Resumen'],['evidence','Evidencia'],['changes','Cambios'],['qa','QA'],['audit','Auditoría']].map(([k,v])=>'<button data-tab="'+k+'" class="'+(state.tab===k?'active':'')+'">'+v+'</button>').join('')+'</div><div class="detail-grid"><div>'+body+'</div><aside>'+panel('Acciones supervisadas',wrap('<div class="stack">'+(action||'<p class="muted">No hay acciones de escritura disponibles para este estado.</p>')+'</div><div class="callout">Los cambios requieren revisión humana y digest exacto. MCP permanece en solo lectura.</div>'))+panel('Identidad',wrap(kv([['Rama','<code>'+esc(task.branch)+'</code>'],['Base',linkCommit(task.base)],['Parche',linkCommit(t.patchSha)],['CI inicial',linkRun(t.failure?.runId)],['CI final',linkRun(t.verification?.runId)],['Digest','<code>'+esc(t.proposalHash)+'</code>']])))+'</aside></div>';
}
function render(){
 const active=state.tasks.filter(t=>!['COMPLETED','STOPPED'].includes(t.phase));
 const waiting=state.tasks.filter(t=>t.phase==='AWAITING_APPROVAL');
 const completed=state.tasks.filter(t=>t.phase==='COMPLETED');
 $('breadcrumb').textContent=state.selected||names[state.view];
 document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===state.view&&!state.selected));
 $('new-task').textContent=state.view==='projects'?'+ Nuevo proyecto':'+ Nueva tarea';
 if(state.view==='projects'&&!state.selected){if(typeof renderProjects==='function')renderProjects();return;}
 if(state.selected&&state.detail){$('content').innerHTML=detail(state.detail);return;}
 const q=state.filter.toLowerCase(),filtered=state.tasks.filter(t=>(t.task.id+' '+t.objective+' '+t.task.branch+' '+t.phase).toLowerCase().includes(q));
 if(state.view==='overview')$('content').innerHTML=head('Resumen del workspace','Controla el estado de tus tareas de reparación, evidencias y autorizaciones desde un entorno local.')+'<div class="metrics">'+metric('Tareas activas',active.length,'En curso')+metric('Por aprobar',waiting.length,'Revisión humana',waiting.length?'warn':'')+metric('Completadas',completed.length,'Histórico local','good')+metric('Detenidas',state.tasks.filter(t=>t.phase==='STOPPED').length,'Requieren revisión')+'</div>'+panel('Tareas recientes',taskTable([...state.tasks].sort((a,b)=>(last(b)||'').localeCompare(last(a)||'')).slice(0,10)),button('Ver todas','all-tasks'))+panel('Modelo de operación',wrap('<p>Orquestador determinista · razonamiento revisado · autorización explícita · GitHub Actions.</p><p class="muted">La interfaz no inicia turnos de ChatGPT ni publica cambios sin aprobación local.</p>'));
 else if(state.view==='tasks')$('content').innerHTML=head('Tareas','Manifiestos, alcance y estado del ciclo de rectificación.')+panel('Todas las tareas',taskTable(filtered),'<input id="search" class="search" placeholder="Buscar tarea, rama o estado…" value="'+esc(state.filter)+'">');
 else if(state.view==='approvals')$('content').innerHTML=head('Aprobaciones','Revisa el contenido exacto antes de autorizar una publicación.')+panel('Propuestas pendientes',taskTable(waiting));
 else if(state.view==='runs')$('content').innerHTML=head('Ejecuciones QA','Resultados de CI asociados a los commits de cada tarea.')+state.tasks.filter(t=>t.failure||t.verification).map(t=>panel(t.task.id,wrap('<div class="actions">'+badge(t.phase)+' '+linkRun(t.failure?.runId)+' → '+linkRun(t.verification?.runId)+'</div>'),'<button class="secondary" data-task="'+esc(t.task.id)+'">Abrir tarea</button>')).join('');
 else $('content').innerHTML=head('Auditoría','Transiciones persistidas en el estado local; no es un registro inmutable.')+state.tasks.filter(t=>t.audit?.length).map(t=>panel(t.task.id,wrap(timeline(t.audit)))).join('');
}
async function openTask(id){try{state.detail=await api('tasks/'+id);state.selected=id;state.tab='summary';render()}catch(e){note(e.message,true)}}
function modal(title,body,label,fn){
 $('modal-title').textContent=title;$('modal-body').innerHTML=body;$('modal-actions').innerHTML='<button class="secondary" id="cancel-modal">Cancelar</button><button class="primary" id="confirm-modal">'+esc(label)+'</button>';
 $('cancel-modal').onclick=()=>$('modal').close();
 $('confirm-modal').onclick=async()=>{try{await fn()}catch(e){note(e.message,true)}};
 $('modal').showModal();
}
async function action(id,name,data){
 if(state.pending)return;state.pending=true;$('modal').close();render();note('Ejecutando '+name+'…');
 try{const r=await api('tasks/'+id+'/'+name,'POST',data);state.selected=id;state.detail=r.task;note('Operación finalizada · '+r.task.phase);await refresh()}
 catch(e){note(e.message,true);await refresh()}
 finally{state.pending=false;render()}
}
const field=(id,label,placeholder='')=>'<label class="field">'+esc(label)+'<input id="'+id+'" placeholder="'+esc(placeholder)+'" autocomplete="off"></label>';
const area=(id,label)=>'<label class="field">'+esc(label)+'<textarea id="'+id+'" spellcheck="false" placeholder="{ … }"></textarea></label>';
async function newTask(){modal('Nueva tarea',area('manifest','Manifiesto JSON autorizado')+'<p class="muted">Solo ramas y archivos del laboratorio definidos por v6.2.</p>','Inicializar',()=>{const manifest=JSON.parse($('manifest').value);if(!/^[a-z0-9-]{1,40}$/.test(manifest.id||''))throw Error('ID inválido');return action(manifest.id,'init',{manifest})});try{const template=await api('template');if($('manifest')&&!$('manifest').value)$('manifest').value=JSON.stringify(template,null,2)}catch(e){note(e.message,true)}}
async function handle(a){
 const t=state.detail,id=state.selected;
 if(a==='all-tasks'){state.view='tasks';render();return}
 if(!t||state.pending)return;
 if(a==='copy-context'){try{await navigator.clipboard.writeText(context(t));note('Contexto sintético copiado. Revísalo antes de compartir.')}catch{modal('Contexto de análisis','<pre>'+esc(context(t))+'</pre>','Cerrar',()=>$('modal').close())}return}
 if(a==='collect'||a==='verify')modal(a==='collect'?'Recuperar evidencia':'Verificar CI',field('run-id','Run ID de GitHub Actions',t.verificationRunId||''),'Consultar',()=>{const runId=$('run-id').value.trim();if(!/^[1-9][0-9]{0,19}$/.test(runId))throw Error('Run ID inválido');return action(id,a,{runId})});
 if(a==='context')modal('Construir contexto','<p>Recuperará exclusivamente las fuentes autorizadas por el manifiesto y verificará sus hashes.</p>','Construir',()=>action(id,a,{}));
 if(a==='propose')modal('Registrar propuesta',area('proposal','JSON de la propuesta')+'<p class="muted">No publica código. Genera el digest para revisión.</p>','Registrar',()=>action(id,a,{proposal:JSON.parse($('proposal').value)}));
 if(a==='approve'){
 state.tab='changes';render();
 modal('Autorizar publicación','<p>Se creará un único commit en <code>'+esc(t.task.branch)+'</code>. Revisa los archivos y el digest exacto.</p>'+changes(t)+field('digest','Escribe o pega el digest completo')+'<label class="field"><span><input type="checkbox" id="confirmed"> He revisado todos los cambios y autorizo este commit.</span></label>','Autorizar y publicar',()=>{const digest=$('digest').value.trim();if(!$('confirmed').checked||digest!==t.proposalHash)throw Error('Confirma y escribe el digest exacto');return action(id,'apply',{digest,confirmed:true})})
 }
}
$('nav').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(!b)return;state.view=b.dataset.view;state.selected=null;state.detail=null;state.filter='';render()});
$('content').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.task)openTask(b.dataset.task);if(b.dataset.tab){state.tab=b.dataset.tab;render()}if(b.dataset.action)handle(b.dataset.action)});
$('content').addEventListener('input',e=>{if(e.target.id==='search'){state.filter=e.target.value;const pos=e.target.selectionStart;render();$('search')?.focus();$('search')?.setSelectionRange(pos,pos)}});
$('refresh').onclick=()=>{if(state.view==='projects')loadProjects();else refresh()};$('new-task').onclick=()=>{if(state.view==='projects')openProjectImport();else newTask()};$('close-modal').onclick=()=>$('modal').close();
$('theme').onclick=()=>{document.documentElement.classList.toggle('light');localStorage.setItem('agent-control-theme',document.documentElement.classList.contains('light')?'light':'dark')};
if(localStorage.getItem('agent-control-theme')==='light')document.documentElement.classList.add('light');
refresh();
