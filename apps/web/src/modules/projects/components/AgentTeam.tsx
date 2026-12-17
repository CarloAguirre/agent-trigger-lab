import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {claudeUsageKeys,parseClaudeUsage,type ClaudeEfficiency,type ExecutionProfile,type RunnerState,type GeneralRunnerState} from '@agent/contracts';
import {Icon,Panel} from '../../../shared/components';
import {useActivityLog,type ActivityLogRow} from '../hooks/useActivityLog';
import './AgentTeam.css';
import {decodeAgentEvent,type AgentEvent} from './agent-team-events';
function Monitor({rows,count,active,launchId,error,activity,planning,loading,verified,parallel,verifiedActivities}:{rows:ActivityLogRow[];count:number;active:boolean;launchId?:string;error?:boolean;activity?:string;planning:boolean;loading:boolean;verified?:boolean;parallel?:boolean;verifiedActivities?:readonly string[]}){
 const [selected,setSelected]=useState(1),[follow,setFollow]=useState(true);
 const viewport=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{const el=viewport.current;if(follow&&el)el.scrollTop=el.scrollHeight},[rows,selected,follow]);
 useEffect(()=>{setSelected(n=>Math.min(n,count))},[count]);
 const latest=launchId??rows.at(-1)?.launchId;
 const launchRows=rows.filter(r=>r.launchId===latest);
 const boundary=parallel?launchRows.reduce((last,r,i)=>r.message.startsWith('[ACC] Tanda paralela autorizada · ')||r.message==='[ACC] Ejecución individual autorizada'?i:last,-1):-1;
 const events=launchRows.slice(Math.max(0,boundary)).map(decodeAgentEvent).filter((e):e is AgentEvent=>e!==null);
 const slots=Array.from({length:count},(_,i)=>{
  const id=i+1,list=events.filter(e=>e.slot===id),state=list.filter(e=>['RUNNING','DONE','FAILED'].includes(e.kind)).at(-1),status=state?.kind??(planning&&active&&id===1?'RUNNING':'IDLE');
  const samples=list.filter(e=>e.kind==='USAGE').map(e=>parseClaudeUsage(e.body)).filter((s):s is NonNullable<typeof s>=>s!==null);
  const keys=claudeUsageKeys.filter(k=>k!=='costUsd'),known=samples.filter(s=>keys.some(k=>s[k]!==null)).length,partial=samples.some(s=>keys.some(k=>s[k]===null));
  const tokens=samples.reduce((sum,s)=>sum+claudeUsageKeys.filter(k=>k!=='costUsd').reduce((n,k)=>n+(s[k]??0),0),0);
  const confirmed=parallel?!!state?.row.activityId&&verifiedActivities?.includes(state.row.activityId):verified&&id===1;
  return {id,list,state,confirmed,status:confirmed?'DONE':status==='RUNNING'&&!active?'INTERRUPTED':status,known,partial,samples:samples.length,tokens};
 });
 const selectedSlot=slots[Math.min(selected,count)-1],busy=slots.filter(s=>s.status==='RUNNING').length;
 const labels:Record<string,string>={RUNNING:'Trabajando',DONE:'Finalizado',FAILED:'Error',IDLE:'Disponible',INTERRUPTED:'Interrumpido'};
 return <><div className="agent-team-summary"><span><strong>{busy}/{count}</strong> en ejecución</span><span>{planning?'Planificación del proyecto':parallel?'Actividades de la tanda · integración por orden':activity||'Sin actividad asignada'}</span>{error&&<span className="warn">Registro no disponible</span>}</div>
 <div className="agent-team-grid">{slots.map(s=><button type="button" key={s.id} className={'agent-team-slot '+(selectedSlot.id===s.id?'selected':'')} aria-pressed={selectedSlot.id===s.id} onClick={()=>setSelected(s.id)}>
 <span className={'agent-team-avatar '+s.status.toLowerCase()}><Icon name="bot" size={30}/></span><strong>Agente {String(s.id).padStart(2,'0')}</strong><small>{s.confirmed?'Commit y evidencia verificados por ACC':s.state?.body||(planning&&s.id===1&&active?'Preparando planificación':'Sin asignación')}</small><span className={'agent-team-state '+s.status.toLowerCase()}><i/>{labels[s.status]}</span><small>{s.known?s.tokens.toLocaleString('es-CL')+' tokens'+(s.partial?' (parcial)':''):'—'}</small>
 </button>)}</div>
 <div className="agent-team-detail"><div className="agent-team-log-title"><strong>Agente {String(selectedSlot.id).padStart(2,'0')}</strong><small>{selectedSlot.samples?selectedSlot.samples+' invocaciones · '+(selectedSlot.known?selectedSlot.tokens.toLocaleString('es-CL')+' tokens'+(selectedSlot.partial?' (parcial)':''):'tokens sin dato'):planning?'Registro de planificación':'Registro individual'}</small><button type="button" className="secondary" aria-pressed={follow} onClick={()=>setFollow(v=>!v)}>{follow?'Pausar seguimiento':'Seguir nuevos mensajes'}</button></div><div ref={viewport} className="agent-team-log" role="log" aria-live="off">{selectedSlot.list.length?selectedSlot.list.filter(e=>e.kind!=='USAGE').slice(-40).map(e=><div key={e.row.id}><time>{new Date(e.row.at).toLocaleTimeString('es-CL')}</time><span>{e.body}</span></div>):<span>{loading?'Cargando registro…':active?'Esperando los primeros eventos…':'Sin eventos registrados.'}</span>}</div></div></>;
}
function LiveMonitor({projectId,activityId,...props}:{projectId:string;activityId:string|null|undefined;count:number;active:boolean;launchId?:string;activity?:string;planning:boolean;verified?:boolean;parallel?:boolean;verifiedActivities?:readonly string[]}){
 const {rows,error,loading}=useActivityLog(projectId,activityId,props.parallel?props.launchId:undefined);return <Monitor {...props} rows={rows} error={error} loading={loading}/>;
}
export function AgentTeam({projectId,profile,locked,onChange,runner,launchId,active,planningActive}:{projectId:string;profile:ExecutionProfile;locked:boolean;onChange:(profile:ExecutionProfile)=>void;runner:RunnerState|null;launchId?:string;active:boolean;planningActive:boolean}){
 const count=profile.maxAgents??1,activityId=typeof runner?.activityId==='string'?runner.activityId:undefined,activity=typeof runner?.title==='string'?runner.title:undefined;
 const [view,setView]=useState<'auto'|'planning'>('auto');
 const planning=planningActive||!activityId||view==='planning';
 function change(next:number){const {maxAgents:_old,parallel:_parallel,...rest}=profile;onChange({...rest,...(next>1?{maxAgents:next,...(profile.parallel?{parallel:true as const}:{})}:{})})}
 function changeEfficiency(next:ClaudeEfficiency){const {efficiency:_old,...rest}=profile;onChange({...rest,...(next==='BALANCED'?{}:{efficiency:next})})}
 return <section className="agent-team"><Panel title="Equipo agéntico"><div className="panel-body"><div className="agent-team-toolbar"><span className="muted">{profile.parallel?'Implementación paralela':'Asignación adaptativa'}</span><label><select aria-label="Perfil de eficiencia" title="Profundidad de revisión y selección de contexto" value={profile.efficiency??'BALANCED'} disabled={locked} onChange={e=>changeEfficiency(e.target.value as ClaudeEfficiency)}><option value="ECONOMY">Económico</option><option value="BALANCED">Equilibrado</option><option value="DEEP">Exhaustivo</option></select></label><label><span>Máx. agentes</span><select aria-label="Cantidad de agentes simultáneos" value={count} disabled={locked} onChange={e=>change(Number(e.target.value))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label></div>{activityId&&!planningActive&&<div className="agent-team-log-title"><button type="button" className="secondary" aria-pressed={planning} onClick={()=>setView(v=>v==='auto'?'planning':'auto')}>{planning?'Ver actividad actual':'Ver planificación'}</button></div>}<LiveMonitor key={projectId+':'+(planning?'planning':profile.parallel?'parallel':activityId)+':'+(launchId??'')} projectId={projectId} activityId={planning?null:profile.parallel?undefined:activityId!} parallel={!planning&&profile.parallel===true} verifiedActivities={runner?.schema===2&&Array.isArray(runner.history)?(runner as GeneralRunnerState).history.filter(h=>h.conclusion==='success').map(h=>h.activityId):[]} count={count} active={planning?planningActive:active} launchId={launchId} activity={activity} planning={planning} verified={!planning&&runner?.schema===2&&Array.isArray(runner.history)&&(runner as GeneralRunnerState).history.some(h=>h.activityId===activityId&&h.conclusion==='success')}/></div></Panel></section>;
}
