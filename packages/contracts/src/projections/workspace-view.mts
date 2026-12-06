// A projection for the authorized UI, not a new execution or authentication capability.
import type {ProjectDetail} from '../dtos/projects.mjs';
import type {ValidatedPlan} from '../dtos/planning.mjs';
import type {RunnerState} from '../dtos/runner.mjs';
import {validLocalCdEvidence} from '../dtos/local-cd.mjs';
import type {WorkspaceView,WorkspaceActivityPhase} from '../dtos/workspace.mjs';
import {exact,boundedString,hex64,uuid,mode,finite} from './workspace-guards.mjs';
const clip=(v:unknown,max=180)=>typeof v==='string'?v.slice(0,max):'';
const runningPhases=['PREPARING','WAITING_COMMIT','WAITING_CI','CI_FAILED','BLOCKED','STOPPED','EXPIRED','INTERRUPTED'] as const;
const currentPhase=(v:string):v is typeof runningPhases[number]=>runningPhases.some(p=>p===v);
type ViewState=RunnerState&{activityId?:string;next?:{id:string}|null;commit?:string|null;runId?:string|null;history?:{activityId:string;conclusion?:string|null;commit?:string|null;runId?:string|null;localCd?:unknown}[]};
export function workspaceView(project:ProjectDetail,plan:ValidatedPlan,value:RunnerState,now=Date.now()):WorkspaceView{
 const state=value as ViewState;
 const history=Array.isArray(state.history)?state.history:[];
 const activities=plan.activities.map(a=>{
  const item=project.activities.find(x=>x.id===a.id),evidence=history.find(x=>x.activityId===a.id),current=state.activityId===a.id;
  const phase:WorkspaceActivityPhase=evidence?.conclusion==='success'?'VERIFIED':evidence?.conclusion==='human_accepted'?'ACCEPTED':state.next?.id===a.id&&state.phase==='HUMAN_REQUIRED'?'HUMAN_REQUIRED':current&&currentPhase(state.phase)?state.phase:'PENDING';
  const observed=evidence?.localCd??(current?state.localCd:undefined);
  const localCd=validLocalCdEvidence(observed)?observed.status:current&&state.localCd===null&&state.conclusion==='success'?(state.phase==='WAITING_CI'?'PENDING' as const:'UNAVAILABLE' as const):undefined;
  return {id:clip(a.id,200),wbs:clip(item?.wbs,60),title:clip(item?.title),mode:a.mode,phase,commit:evidence?.commit||(current?state.commit:null)||null,runId:evidence?.runId||(current?state.runId:null)||null,...(localCd?{localCd}:{})};
 });
 return {schema:1,projectId:state.projectId,proposalHash:state.proposalHash,name:clip(project.name),repository:state.repository,branch:state.branch,phase:state.phase,activities,updatedAt:now};
}
export function validWorkspaceView(v:unknown):v is WorkspaceView{
 if(!exact(v,['schema','projectId','proposalHash','name','repository','branch','phase','activities','updatedAt'])||v.schema!==1||!uuid(v.projectId)||!hex64(v.proposalHash)||typeof v.repository!=='string'||v.branch!=='experiment/project-'+v.projectId||!boundedString(v.name,180)||!boundedString(v.phase,40)||!finite(v.updatedAt)||!Array.isArray(v.activities)||v.activities.length<1||v.activities.length>100)return false;
 const ids=new Set<string>();
 for(const a of v.activities as unknown[]){
  const keys=['id','wbs','title','mode','phase','commit','runId'];
  if(a&&typeof a==='object'&&Object.hasOwn(a,'localCd'))keys.push('localCd');
  if(!exact(a,keys)||('localCd' in a&&!['PENDING','PASS','FAIL','UNAVAILABLE'].includes(String(a.localCd)))||!boundedString(a.id,200)||!a.id||ids.has(a.id)||!boundedString(a.wbs,60)||!boundedString(a.title,180)||!mode(a.mode)||typeof a.phase!=='string'||!['VERIFIED','ACCEPTED','PENDING','HUMAN_REQUIRED',...runningPhases].includes(a.phase)||!(a.commit===null||typeof a.commit==='string'&&/^[a-f0-9]{40}$/.test(a.commit))||!(a.runId===null||typeof a.runId==='string'&&/^\d{1,20}$/.test(a.runId)))return false;
  ids.add(a.id);
 }
 return true;
}
