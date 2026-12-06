import {useEffect,useRef,useState} from 'react';
import type {ProjectDetail,RunnerStatusResponse} from '@agent/contracts';
import type {ProjectPlanner} from '../../planning';
import {nextActivation} from '../domain/launch-view';
import type {RunnerViewState,SessionView} from '../domain/runner-view';
import type {RunnerCall} from '../types';
import {callRunner} from '../services/runner.service';
const active=(s:RunnerViewState|null)=>s?.phase==='PREPARING'||s?.phase==='WAITING_COMMIT'||s?.phase==='WAITING_CI';
const resumable=(s:RunnerViewState|null)=>s?.phase==='INTERRUPTED'||s?.phase==='EXPIRED'||s?.phase==='STOPPED';
export function useRunner(project:ProjectDetail,planner:ProjectPlanner,eligible:boolean,observeExternal=false){
 const base=project.id;
 const [state,setState]=useState<RunnerViewState|null>(null),[session,setSession]=useState<RunnerStatusResponse['session']>('NONE'),[sessionInfo,setSessionInfo]=useState<SessionView|null>(null),[ticket,setTicket]=useState(''),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[launching,setLaunching]=useState(false),[awaitingActivation,setAwaitingActivation]=useState(false);
 const alive=useRef(true),lock=useRef<{action:RunnerCall[0]}|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function call(...[action,data={}]:RunnerCall){
 if(lock.current&&!(action==='stop'&&lock.current.action==='status'))return;const op={action};lock.current=op;if(action!=='status')setBusy(true);if(['start','resume','repair'].includes(action))setLaunching(true);
 try{const result=await callRunner(base,action,data);if(!alive.current||lock.current!==op)return;setState(result.runner);const isStatus=action==='status';if(isStatus){setSession(result.session||'NONE');setSessionInfo(result.sessionInfo||null)}else if(['start','resume','repair'].includes(action)){setSession('NONE');setSessionInfo(null)}setReady(true);setError('');setAwaitingActivation(old=>nextActivation(old,{action,runner:result.runner,session:isStatus?result.session:'NONE',sessionInfo:result.sessionInfo,ticket:result.ticket}));setTicket(result.runner?.phase==='WAITING_COMMIT'&&(!isStatus||result.session==='NONE')?(result.ticket||''):'')}
 catch(e){if(alive.current&&lock.current===op){setError(e instanceof Error?e.message:String(e));setReady(false)}}finally{if(lock.current===op){lock.current=null;if(alive.current){setBusy(false);setLaunching(false)}}}
 }
 useEffect(()=>{if(eligible&&planner.ready)call('status')},[eligible,planner.ready,base]);
 useEffect(()=>{if(observeExternal||!(active(state)||state?.phase==='NEXT_READY')||error)return;const t=setTimeout(()=>call('status'),2000);return()=>clearTimeout(t)},[state,error,observeExternal]);
 useEffect(()=>{if(!observeExternal||!eligible||!planner.ready)return;const t=setInterval(()=>{void call('status')},3000);return()=>clearInterval(t)},[observeExternal,eligible,planner.ready,base]);
 const generic=planner.state?.context?.schema===2&&!state?.wbs||state?.schema===2;
 const canResume=eligible&&ready&&planner.current&&(generic?resumable(state):(state?.canResumeDependency===true||(resumable(state)&&!state?.commit&&(!!state?.history?.length||state?.wbs==='T01.001'))));
 function start(){if(canResume){if(window.confirm('Confirma que no hay una intervención previa de ChatGPT en curso ni un commit pendiente para esta actividad. Se comprobará que la rama no cambió antes de reanudar.'))call('resume');return}if(state?.phase==='NEXT_READY'||generic&&state?.phase==='COMPLETED'){call('start');return}if(window.confirm('¿Preparar ejecución en una rama aislada? La sesión se autoriza en el componente de ChatGPT. No se modifica la rama base.'))call('start')}
 return {state,session,sessionInfo,generic,ticket,ready,busy,error,launching,awaitingActivation,call,start,active:active(state)||state?.phase==='NEXT_READY',canStart:eligible&&ready&&planner.current&&!!planner.state?.plan&&(!generic||planner.state.phase==='PLAN_REVIEWED')&&!!planner.config.github?.permissions?.push&&(!state||state.phase==='NEXT_READY'||generic&&state.phase==='COMPLETED'||canResume)&&!busy&&!planner.busy};
}
export type RunnerView=ReturnType<typeof useRunner>;
