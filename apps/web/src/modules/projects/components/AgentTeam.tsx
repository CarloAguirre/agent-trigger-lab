import React,{useEffect,useState} from 'react';
import {claudeUsageKeys,parseClaudeUsage,type ExecutionProfile,type RunnerState} from '@agent/contracts';
import {Icon,Panel} from '../../../shared/components';
import {useActivityLog} from '../hooks/useActivityLog';
import type {ActivityLogRow} from '../services/activity-log.service';
import './AgentTeam.css';
type AgentEvent={slot:number;kind:string;body:string;row:ActivityLogRow};
function decode(row:ActivityLogRow):AgentEvent|null{
 const match=/^\[(ACC|Claude|Pstack|CI local|TDD|Git)\] Agente (0[1-5]) \| (RUNNING|DONE|FAILED|LOG|USAGE) \| (.*)$/.exec(row.message);
 if(!match||match[3]!=='LOG'&&match[1]!=='ACC')return null;
 return {slot:Number(match[2]),kind:match[3],body:match[4],row};
}
function Monitor({rows,count,active,launchId,error,activity}:{rows:ActivityLogRow[];count:number;active:boolean;launchId?:string;error?:boolean;activity?:string}){
 const [selected,setSelected]=useState(1);
 useEffect(()=>{setSelected(n=>Math.min(n,count))},[count]);
 const latest=launchId??rows.at(-1)?.launchId;
 const events=rows.filter(r=>r.launchId===latest).map(decode).filter((e):e is AgentEvent=>e!==null);
 const slots=Array.from({length:count},(_,i)=>{
  const id=i+1,list=events.filter(e=>e.slot===id),state=list.filter(e=>['RUNNING','DONE','FAILED'].includes(e.kind)).at(-1),status=state?.kind??'IDLE';
  const samples=list.filter(e=>e.kind==='USAGE').map(e=>parseClaudeUsage(e.body)).filter((s):s is NonNullable<typeof s>=>s!==null);
  const known=samples.filter(s=>s.costUsd!==null),usd=known.reduce((sum,s)=>sum+(s.costUsd??0),0);
  const tokens=samples.reduce((sum,s)=>sum+claudeUsageKeys.filter(k=>k!=='costUsd').reduce((n,k)=>n+(s[k]??0),0),0);
  return {id,list,state,status:status==='RUNNING'&&!active?'INTERRUPTED':status,usd,known:known.length,samples:samples.length,tokens};
 });
 const selectedSlot=slots[Math.min(selected,count)-1],busy=slots.filter(s=>s.status==='RUNNING').length;
 const labels:Record<string,string>={RUNNING:'Trabajando',DONE:'Finalizado',FAILED:'Error',IDLE:'Disponible',INTERRUPTED:'Interrumpido'};
 return <><div className="agent-team-summary"><span><strong>{busy}/{count}</strong> en ejecución</span><span>{activity||'Sin actividad asignada'}</span>{error&&<span className="warn">Registro no disponible</span>}</div>
 <div className="agent-team-grid">{slots.map(s=><button type="button" key={s.id} className={'agent-team-slot '+(selectedSlot.id===s.id?'selected':'')} aria-pressed={selectedSlot.id===s.id} onClick={()=>setSelected(s.id)}>
 <span className={'agent-team-avatar '+s.status.toLowerCase()}><Icon name="bot" size={30}/></span><strong>Agente {String(s.id).padStart(2,'0')}</strong><small>{s.state?.body||'Sin asignación'}</small><span className={'agent-team-state '+s.status.toLowerCase()}><i/>{labels[s.status]}</span><small>{s.known?'US$ '+s.usd.toLocaleString('es-CL',{maximumFractionDigits:4,minimumFractionDigits:2})+(s.known<s.samples?' (parcial)':''):'—'}</small>
 </button>)}</div>
 <div className="agent-team-detail"><div className="agent-team-log-title"><strong>Agente {String(selectedSlot.id).padStart(2,'0')}</strong><small>{selectedSlot.samples?selectedSlot.samples+' invocaciones · '+selectedSlot.tokens.toLocaleString('es-CL')+' tokens registrados':'Registro individual'}</small></div><div className="agent-team-log" role="log" aria-live="off">{selectedSlot.list.length?selectedSlot.list.filter(e=>e.kind!=='USAGE').slice(-40).map(e=><div key={e.row.id}><time>{new Date(e.row.at).toLocaleTimeString('es-CL')}</time><span>{e.body}</span></div>):<span>Sin eventos registrados.</span>}</div></div></>;
}
function LiveMonitor({projectId,activityId,...props}:{projectId:string;activityId:string;count:number;active:boolean;launchId?:string;activity?:string}){
 const {rows,error}=useActivityLog(projectId,activityId);return <Monitor {...props} rows={rows} error={error}/>;
}
export function AgentTeam({projectId,profile,locked,onChange,runner,launchId,active}:{projectId:string;profile:ExecutionProfile;locked:boolean;onChange:(profile:ExecutionProfile)=>void;runner:RunnerState|null;launchId?:string;active:boolean}){
 const count=profile.maxAgents??1,activityId=typeof runner?.activityId==='string'?runner.activityId:undefined,activity=typeof runner?.title==='string'?runner.title:undefined;
 function change(next:number){onChange({agent:profile.agent,localCd:profile.localCd,integrationPr:profile.integrationPr,...(next>1?{maxAgents:next}:{})})}
 return <section className="agent-team"><Panel title="Equipo agéntico"><div className="panel-body"><div className="agent-team-toolbar"><span className="muted">Capacidad simultánea · especialistas en paralelo, escritura coordinada</span><label><span>Agentes</span><select aria-label="Cantidad de agentes simultáneos" value={count} disabled={locked} onChange={e=>change(Number(e.target.value))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label></div>{activityId?<LiveMonitor key={projectId+':'+activityId+':'+(launchId??'')} projectId={projectId} activityId={activityId} count={count} active={active} launchId={launchId} activity={activity}/>:<Monitor rows={[]} count={count} active={false}/>}</div></Panel></section>;
}
