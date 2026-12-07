import {useEffect,useRef,useState} from 'react';
import type {ProjectDetail} from '@agent/contracts';
import type {ProjectPlanner} from '../../planning';
import {useLocalCdStatus} from './useLocalCdStatus';
import {getMultiAgentStatus,callMultiAgent,type Status,type Launch,type PlayReply} from '../services/multi-agent.service';
export function useMultiAgentDashboard(project:ProjectDetail,planner:ProjectPlanner){
 const id=project.id,plan=planner.state?.plan,repo=planner.config.github?.repository,cd=useLocalCdStatus(repo);
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[agentCount,setAgentCount]=useState<1|2>(2),[launches,setLaunches]=useState<Launch[]>([]),[showLaunches,setShowLaunches]=useState(false),[human,setHuman]=useState<string|null>(null),[evidence,setEvidence]=useState('');
 const mounted=useRef(true),actionLock=useRef(false),pollLock=useRef(false),requestVersion=useRef(0);
 useEffect(()=>{
  mounted.current=true;
  const refresh=async()=>{if(actionLock.current||pollLock.current)return;pollLock.current=true;const version=requestVersion.current;try{const next=await getMultiAgentStatus(id);if(mounted.current&&version===requestVersion.current&&!actionLock.current){setStatus(next);setError('');if(next.state!=='WAITING_AGENTS'){setLaunches([]);setShowLaunches(false)}}}catch{if(mounted.current&&version===requestVersion.current)setError('Estado de ACC no disponible. Consulta el backend antes de continuar.')}finally{pollLock.current=false}};
  void refresh();const timer=setInterval(()=>void refresh(),3000);
  return()=>{mounted.current=false;clearInterval(timer);requestVersion.current++};
 },[id]);
 const s=status?.snapshot,active=status?.state==='RUNNING'||status?.state==='WAITING_AGENTS';
 const canPlay=status?.state==='NOT_STARTED'&&!error&&!busy&&planner.current&&planner.state?.phase==='PLAN_REVIEWED'&&!!plan&&!!repo&&cd.ready;
 async function action<T>(kind:'play'|'stop'|'accept-human',data:unknown,handle:(result:T)=>void){
  if(actionLock.current)return;actionLock.current=true;requestVersion.current++;setBusy(true);setError('');
  try{const result=await callMultiAgent<T>(id,kind,data);if(mounted.current)handle(result)}
  catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Operación no confirmada. Consulta ACC.')}
  finally{actionLock.current=false;if(mounted.current)setBusy(false)}
 }
 function play(){
  if(!canPlay||!plan)return;
  if(!window.confirm('Autorizar este plan revisado para '+agentCount+' agente(s) ChatGPT Desktop, ramas experimentales, PR nativo y doble CI/CD. Confirma que los agentes tienen GitHub conectado, que mantendrás sus paneles activos y que aceptas una prueba experimental. No se modifica main ni se despliega.'))return;
  void action<PlayReply>('play',{proposalHash:plan.proposalHash,agentCount,experimentalHostConfirmed:true},r=>{setLaunches(r.launches);setShowLaunches(true);setStatus({state:'WAITING_AGENTS',snapshot:null})});
 }
 function stop(){
  if(!active||!window.confirm('¿Detener todos los despachos? Un commit o merge ya iniciado puede terminar; ACC conserva sus reservas y evidencia.'))return;
  void action<Status>('stop',{},r=>{setStatus(r);setLaunches([]);setShowLaunches(false)});
 }
 function accept(){
  if(!human||!plan||!evidence.trim()||!window.confirm('Confirmo la aceptación humana de esta actividad.'))return;
  void action<Status>('accept-human',{proposalHash:plan.proposalHash,activityId:human,evidence:evidence.trim()},r=>{setStatus(r);setHuman(null);setEvidence('')});
 }

 return {plan,cd,status,busy,error,agentCount,setAgentCount,launches,showLaunches,setShowLaunches,human,setHuman,evidence,setEvidence,s,active,canPlay,play,stop,accept};
}
