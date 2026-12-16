import React from 'react';
import {claudeUsageKeys,emptyClaudeUsage,type ClaudeUsageTotals,type ProjectDetail,type UsageMetric} from '@agent/contracts';
import {Panel,Metric} from '../../../shared/components';
import {useClaudeUsage} from '../hooks/useClaudeUsage';
const number=(n:number)=>n.toLocaleString('es-CL');
const usd=(n:number)=>'US$ '+n.toLocaleString('es-CL',{minimumFractionDigits:2,maximumFractionDigits:4});
function metric(t:ClaudeUsageTotals,m:UsageMetric,format=number){return m.reported?format(m.total)+(m.reported<t.calls?' (parcial)':''):'—'}
export function ClaudeUsage({project}:{project:ProjectDetail}){
 const {report,error}=useClaudeUsage(project.id),total=report?.total??emptyClaudeUsage();
 const rows=[{id:null,label:'Planificación EDT'},...project.activities.filter(a=>a.scope==='DEVELOPMENT').map(a=>({id:a.id,label:a.wbs+' · '+a.title}))];
 const tokens=claudeUsageKeys.filter(k=>k!=='costUsd'),known=tokens.some(k=>total[k].reported>0),partial=tokens.some(k=>total[k].reported<total.calls);
 const inputTotal=total.input.total+total.cacheRead.total+total.cacheWrite.total;
 const cacheKnown=total.calls>0&&[total.input,total.cacheRead,total.cacheWrite].every(m=>m.reported===total.calls);
 const reuse=cacheKnown&&inputTotal>0?Math.round(100*total.cacheRead.total/inputTotal)+'% de entrada reutilizada':'Entrada, salida y caché';
 const lookup=new Map(report?.groups.map(g=>[g.activityId,g.totals])??[]);
 return <Panel title="Consumo de Claude Code"><div className="panel-body">
 {error&&<p className="warn">No se pudo actualizar el consumo; se reintentará.</p>}
 {!report&&!error&&<p className="muted">Cargando consumo…</p>}
 {report&&!total.calls&&<p className="muted">Todavía no hay métricas registradas. Las ejecuciones anteriores a esta versión no se reconstruyen.</p>}
 {report?.truncated&&<p className="warn">Resumen parcial: se alcanzó el límite de 10.000 registros.</p>}
 <div className="metrics"><Metric label="Costo equivalente API" value={metric(total,total.costUsd,usd)} caption="No es la factura de tu suscripción"/><Metric label="Tokens contabilizados" value={known?number(tokens.reduce((n,k)=>n+total[k].total,0))+(partial?' (parcial)':''):'—'} caption={reuse}/><Metric label="Invocaciones" value={total.calls} caption="Con registro de consumo"/><Metric label="Fallos de Claude" value={total.failed} caption="No incluye fallos de CI local"/></div>
 <div className="table-wrap"><table><thead><tr><th>Actividad</th><th>Invocaciones</th><th>Entrada</th><th>Salida</th><th>Caché leída</th><th>Caché creada</th><th>USD equivalente</th></tr></thead><tbody>{rows.map(row=>{const t=lookup.get(row.id)??emptyClaudeUsage();return <tr key={row.id??'planning'}><td>{row.label}</td><td>{t.calls||'—'}</td><td>{metric(t,t.input)}</td><td>{metric(t,t.output)}</td><td>{metric(t,t.cacheRead)}</td><td>{metric(t,t.cacheWrite)}</td><td>{metric(t,t.costUsd,usd)}</td></tr>})}</tbody></table></div>
 </div></Panel>;
}
