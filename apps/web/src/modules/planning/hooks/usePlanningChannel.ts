import {useEffect,useRef,useState} from 'react';
import {projectEligible,type ProjectDetail,type PlanningJob} from '@agent/contracts';
import type {ProjectPlanner} from './useProjectPlanner';
import {callPlanningChannel,type ChannelAction} from '../services/planning.service';
const active=(p:PlanningJob['phase']|undefined)=>p==='WAITING_CHAT'||p==='CLAIMED'||p==='RECEIVED';
export function usePlanningChannel(project:ProjectDetail,planner:ProjectPlanner,enabled=true){
 const base=project.id;
 const eligible=projectEligible(project,planner.config.github);
 const [job,setJob]=useState<PlanningJob|null>(null),[ticket,setTicket]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[launching,setLaunching]=useState(false);
 const lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function call(action:ChannelAction){
 if(!enabled||lock.current)return;if(action==='dispatch'&&!window.confirm('¿Compartir la EDT y el inventario de rutas del repositorio seleccionado con ChatGPT mediante el canal MCP? Verifica que no incluyan información confidencial o secretos. Solo planificación.'))return;lock.current=true;setBusy(true);if(action==='dispatch')setLaunching(true);
 try{const r=await callPlanningChannel(base,action);if(!alive.current)return;setJob(r.job);planner.setState(r.planner);setError('');if(action==='dispatch')setTicket(r.job?.ticket||'');else if(r.job?.phase!=='WAITING_CHAT')setTicket('')}
 catch(e){if(alive.current)setError(e instanceof Error?e.message:String(e))}finally{lock.current=false;if(alive.current){setBusy(false);setLaunching(false)}}
 }
 useEffect(()=>{if(enabled&&planner.ready&&eligible)call('sync')},[enabled,planner.ready,eligible,base]);
 useEffect(()=>{if(!enabled||!active(job?.phase)||error)return;const id=setTimeout(()=>call('sync'),2000);return()=>clearTimeout(id)},[enabled,job,error]);
 return {eligible,job,ticket,error,busy,launching,active:active(job?.phase),call,canStart:eligible&&planner.ready&&!!planner.config.pstack&&!planner.state?.plan&&!planner.busy&&!busy&&!active(job?.phase)};
}
export type PlanningChannel=ReturnType<typeof usePlanningChannel>;
