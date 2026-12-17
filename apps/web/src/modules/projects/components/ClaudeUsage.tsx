import React,{useState} from 'react';
import {emptyClaudeUsage,type ClaudeUsageTotals,type ProjectDetail} from '@agent/contracts';
import {Panel} from '../../../shared/components';
import {useClaudeUsage} from '../hooks/useClaudeUsage';
import {tokenCount,tokenMetric,tokenKeys} from '../domain/token-display';
import {AccountUsage} from './AccountUsage';
import './ClaudeUsage.css';
const number=(n:number)=>n.toLocaleString('es-CL');
type Row={key:string;label:string;totals:ClaudeUsageTotals};
const phases={plan:'Planificación',review:'Especialistas',tdd:'TDD',implementation:'Implementación',repair:'Reparación'};
function Token({value}:{value:{total:number;known:boolean;partial:boolean}}){
 return <span title={value.known&&value.partial?'Registro parcial; el total real puede ser superior':value.known?undefined:'Sin dato registrado'}>{value.known?number(value.total)+(value.partial?'*':''):'—'}</span>;
}
function Cells({t}:{t:ClaudeUsageTotals}){
 return <><td>{t.calls?number(t.calls):'—'}</td><td>{t.calls?number(t.failed):'—'}</td>{tokenKeys.map(k=><td key={k}><Token value={tokenMetric(t,t[k])}/></td>)}<td><strong><Token value={tokenCount(t)}/></strong></td></>;
}
function subtotal(rows:Row[]){
 const t=emptyClaudeUsage();
 for(const {totals:s} of rows){t.calls+=s.calls;t.failed+=s.failed;for(const k of tokenKeys){t[k].total+=s[k].total;t[k].reported+=s[k].reported;if(s[k].partial)t[k].partial=true}}
 return t;
}
export function ClaudeUsage({project}:{project:ProjectDetail}){
 const {report,error}=useClaudeUsage(project.id),total=report?.total??emptyClaudeUsage();
 const [view,setView]=useState<'activity'|'phase'|'agent'>('activity');
 const lookup=new Map(report?.groups.map(g=>[g.activityId,g.totals])??[]),efficiency=report?.efficiency;
 const base=[{id:null,label:'Planificación EDT'},...project.activities.filter(a=>a.scope==='DEVELOPMENT').map(a=>({id:a.id,label:a.wbs+' · '+a.title}))];
 const activityRows:Row[]=base.map(row=>({key:row.id??'planning',label:row.label,totals:lookup.get(row.id)??emptyClaudeUsage()}));
 const phaseRows:Row[]=(efficiency?.phases??[]).map(x=>({key:x.phase,label:phases[x.phase],totals:x.totals}));
 const agentRows:Row[]=[...phaseRows.filter(x=>x.key==='plan'),...(efficiency?.agents??[]).map(x=>({key:'agent-'+x.slot,label:'Agente '+String(x.slot).padStart(2,'0'),totals:x.totals}))];
 const rows=view==='phase'?phaseRows:view==='agent'?agentRows:activityRows;
 const sum=view==='activity'?total:subtotal(rows),partial=rows.some(r=>tokenCount(r.totals).partial)||tokenCount(sum).partial||report?.truncated;
 return <Panel title="Consumo de Claude Code"><div className="panel-body">
  <AccountUsage/>
  <div className="usage-toolbar usage-table-toolbar"><small>Tokens del proyecto</small><select aria-label="Agrupar consumo" value={view} onChange={e=>setView(e.target.value as typeof view)}><option value="activity">Por actividad</option><option value="phase">Por fase</option><option value="agent">Por agente</option></select></div>
  {error&&<p className="warn" role="status">No se pudo actualizar el registro.</p>}
  {!report&&!error&&<p className="muted">Cargando consumo…</p>}
  <div className="table-wrap usage-table"><table><thead><tr><th>{view==='activity'?'Actividad':view==='phase'?'Fase':'Agente'}</th><th>Invoc.</th><th>Fallos</th><th>Entrada</th><th>Salida</th><th>Caché leída</th><th>Caché creada</th><th>Total tokens</th></tr></thead><tbody>{rows.map(row=><tr key={row.key}><td>{row.label}</td><Cells t={row.totals}/></tr>)}{!rows.length&&<tr><td colSpan={8} className="muted">Sin registros para esta agrupación.</td></tr>}</tbody><tfoot><tr><th scope="row">{view==='agent'?'Total atribuido':'Total'}</th><Cells t={sum}/></tr></tfoot></table></div>
  <p className="usage-footnote muted">— Sin dato{partial?' · * Registro parcial':''}{report?.truncated?' · Límite de registros alcanzado':''}{view==='agent'?' · Solo invocaciones atribuidas a agentes y planificación':''}.</p>
 </div></Panel>;
}
