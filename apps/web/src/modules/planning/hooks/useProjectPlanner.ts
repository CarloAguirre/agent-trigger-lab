import {useEffect,useRef,useState} from 'react';
import type {ProjectDetail,PlannerState,Integrations,PlanReview} from '@agent/contracts';
import {getPlanner,preparePlan,submitProposal,approvePlan} from '../services/planning.service';
import {getIntegrations} from '../../integrations/services/integrations.service';
import {phaseLabel,isCurrentPlan} from '../domain/plan-view';
type PlannerAction=['context',Record<string,never>]|['proposal',unknown]|['approve',PlanReview];
const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error);
export function useProjectPlanner(project:ProjectDetail){
 const base=project.id;
 const [state,setState]=useState<PlannerState|null>(null),[config,setConfig]=useState<Integrations>({}),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false);
 useEffect(()=>{let alive=true;Promise.all([getPlanner(base),getIntegrations(base)]).then(([p,c])=>{if(alive){setState(p.planner);setConfig(c);setReady(true)}}).catch(e=>{if(alive)setError(errorMessage(e))});return()=>{alive=false}},[base]);
 async function act(...[action,data]:PlannerAction):Promise<boolean>{
 if(lock.current)return false;lock.current=true;setBusy(true);setError('');setNotice('');
 try{const r=action==='proposal'?await submitProposal(base,data):action==='approve'?await approvePlan(base,data):await preparePlan(base,data);setState(r.planner);if(!r.planner)throw Error('No se recibió el estado del plan');setNotice(phaseLabel[r.planner.phase]||'Plan guardado');return true}catch(e){setError(errorMessage(e));return false}finally{lock.current=false;setBusy(false)}
 }
 return {state,setState,config,setConfig,ready,busy,error,setError,notice,setNotice,act,current:isCurrentPlan(state,project,config)};
}
export type ProjectPlanner=ReturnType<typeof useProjectPlanner>;
