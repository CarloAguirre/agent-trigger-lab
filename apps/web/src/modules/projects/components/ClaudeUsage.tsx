import React from 'react';
import {claudeUsageKeys,emptyClaudeUsage,type ClaudeUsageTotals,type ProjectDetail,type UsageMetric} from '@agent/contracts';
import {Panel,Metric} from '../../../shared/components';
import {useClaudeUsage} from '../hooks/useClaudeUsage';
import {AccountUsage} from './AccountUsage';
const number=(n:number)=>n.toLocaleString('es-CL');
const usd=(n:number)=>'US$ '+n.toLocaleString('es-CL',{minimumFractionDigits:2,maximumFractionDigits:4});
function metric(t:ClaudeUsageTotals,m:UsageMetric,format=number){return m.reported?format(m.total)+(m.reported<t.calls?' (parcial)':''):'—'}
export function ClaudeUsage({project}:{project:ProjectDetail}){
 const {report,error}=useClaudeUsage(project.id),total=report?.total??emptyClaudeUsage();
 const rows=[{id:null,label:'Planificación EDT'},...project.activities.filter(a=>a.scope==='DEVELOPMENT').map(a=>({id:a.id,label:a.wbs+' · '+a.title}))];
 const tokens=claudeUsageKeys.filter(k=>k!=='costUsd'),known=tokens.some(k=>total[k].reported>0),partial=tokens.some(k=>total[k].reported<total.calls);
 const inputTotal=total.input.total+total.cacheRead.total+total.cacheWrite.total;
 const cacheKnown=total.calls>0&&[total.input,total.cacheRead,total.cacheWrite].every(m=>m.reported===total.calls);
 const cacheObserved=inputTotal>0&&[total.input,total.cacheRead,total.cacheWrite].every(m=>m.reported>0);
 const reuse=cacheObserved?(100*total.cacheRead.total/inputTotal).toLocaleString('es-CL',{maximumFractionDigits:1})+'%'+(cacheKnown?'':' (parcial)'):'—';
 const learning=report?.learning??[];
 const recoveries=learning.reduce((n,r)=>n+r.recoveries,0),incidents=learning.reduce((n,r)=>n+r.incidents,0);
 const efficiency=report?.efficiency,phaseNames={plan:'Planificación',review:'Especialistas',tdd:'TDD',implementation:'Implementación',repair:'Reparación'};
 const lookup=new Map(report?.groups.map(g=>[g.activityId,g.totals])??[]);
 return <Panel title="Consumo de Claude Code"><div className="panel-body">
 {error&&<p className="warn">No se pudo actualizar el consumo; se reintentará.</p>}
 {!report&&!error&&<p className="muted">Cargando consumo…</p>}
 {report&&!total.calls&&<p className="muted">Todavía no hay métricas registradas. Las ejecuciones anteriores a esta versión no se reconstruyen.</p>}
 {report?.truncated&&<p className="warn">Resumen parcial: se alcanzó el límite de 10.000 registros.</p>}
 <AccountUsage/>
 <div className="metrics"><Metric label="Cargo efectivo del proyecto" value="No determinado" caption="Sin datos de facturación atribuibles"/><Metric label="Tokens contabilizados" value={known?number(tokens.reduce((n,k)=>n+total[k].total,0))+(partial?' (parcial)':''):'—'} caption="Entrada, salida y caché"/><Metric label="Invocaciones" value={total.calls} caption={total.failed+' fallidas · solo Claude'}/><Metric label="Contexto leído de caché" value={reuse} caption="Proporción de entrada contabilizada"/></div>
 <p><strong>Equivalencia teórica API: {metric(total,total.costUsd,usd)}</strong> <span className="muted">· referencia comparativa; no representa una factura ni cuota del proyecto.</span></p>
 {learning.length>0&&<details style={{margin:'12px 0'}}><summary>Aprendizaje operativo · {recoveries} recuperaciones sin repetir fase IA · {incidents} incidentes registrados</summary><div className="table-wrap"><table><thead><tr><th>Regla</th><th>Aplicaciones</th><th>Incidentes</th><th>Recuperaciones</th><th>Validaciones</th></tr></thead><tbody>{learning.map(r=><tr key={r.ruleId+':'+r.version}><td>{r.ruleId} v{r.version}</td><td>{r.applications}</td><td>{r.incidents}</td><td>{r.recoveries}</td><td>{r.verified}</td></tr>)}</tbody></table></div><p className="muted">Eventos observados, no estimación de dólares o tokens ahorrados; una actividad puede tener varias aplicaciones.</p></details>}
 {efficiency&&efficiency.phases.length>0&&<details style={{margin:'12px 0'}}><summary>Eficiencia por fase y agente · {efficiency.resumed}/{efficiency.resumeRequests} reanudaciones confirmadas · {efficiency.stoppedRepairs} reparaciones detenidas sin progreso</summary><p className="muted">Modelos solicitados: {efficiency.routing.map(m=>(m.model==='default'?'Configurado':m.model)+' '+m.calls).join(' · ')||'Sin datos históricos'}. Los tokens son los reportados por Claude; no equivalen a cuota ni a ahorro medido.</p><div className="table-wrap"><table><thead><tr><th>Fase / Agente</th><th>Invocaciones</th><th>Salida</th><th>Entrada nueva</th><th>Caché leída</th><th>Equiv. API</th></tr></thead><tbody>{[...efficiency.phases.map(x=>({key:'p:'+x.phase,label:phaseNames[x.phase],t:x.totals})),...efficiency.agents.map(x=>({key:'a:'+x.slot,label:'Agente '+String(x.slot).padStart(2,'0')+' (desarrollo)',t:x.totals}))].map(({key,label,t})=><tr key={key}><td>{label}</td><td>{t.calls}</td><td>{metric(t,t.output)}</td><td>{metric(t,{total:t.input.total+t.cacheWrite.total,reported:Math.min(t.input.reported,t.cacheWrite.reported)})}</td><td>{metric(t,t.cacheRead)}</td><td>{metric(t,t.costUsd,usd)}</td></tr>)}</tbody></table></div><p className="muted">Fases y agentes son vistas alternativas del mismo consumo; no se suman entre sí. Planificación no atribuida a un cupo de desarrollo.</p></details>}
 <div className="table-wrap"><table><thead><tr><th>Actividad</th><th>Invocaciones</th><th>Entrada</th><th>Salida</th><th>Caché leída</th><th>Caché creada</th><th>Equiv. API (USD)</th></tr></thead><tbody>{rows.map(row=>{const t=lookup.get(row.id)??emptyClaudeUsage();return <tr key={row.id??'planning'}><td>{row.label}</td><td>{t.calls||'—'}</td><td>{metric(t,t.input)}</td><td>{metric(t,t.output)}</td><td>{metric(t,t.cacheRead)}</td><td>{metric(t,t.cacheWrite)}</td><td>{metric(t,t.costUsd,usd)}</td></tr>})}</tbody></table></div>
 </div></Panel>;
}
