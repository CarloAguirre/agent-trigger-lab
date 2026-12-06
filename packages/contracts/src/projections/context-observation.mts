import type {RunnerState} from '../dtos/runner.mjs';
import type {PlanMode} from '../dtos/planning.mjs';
export interface ContextObservation {
 schema:1;startedAt:string|number;requests:number;claimed:number;bytes:number;estimatedTokens:number;warningThreshold:number;warning:boolean;method:'utf8-json-bytes-divided-by-four';
}
export interface ObservableSession {estimatedTokens?:number;startedAt:string|number;sent:readonly unknown[];claimed?:number;bytes?:number}
type HandoffState=RunnerState&{baseBranch?:string;lastCommit?:string;activityId?:string;wbs?:string;title?:string;paths?:string[];activityBase?:string;commit?:string|null;runId?:string|null;conclusion?:string|null;next?:{id:string;wbs:string;title:string;mode?:PlanMode}|null;history?:{activityId:string;wbs:string;commit?:string|null;runId?:string|null;conclusion?:string|null}[];contextObservation?:unknown};
// Observable payload only; not the model's context window or billing usage.
export function contextWarningThreshold(value:unknown):number{
 const n=Number(value);return Number.isSafeInteger(n)&&n>=100&&n<=1000000?n:12000;
}
export function observePayload(value:unknown){
 const bytes=new TextEncoder().encode(JSON.stringify(value)).length;
 return {bytes,estimatedTokens:Math.ceil(bytes/4)};
}
export function contextObservation(session:ObservableSession,threshold:number):ContextObservation{
 const estimatedTokens=session.estimatedTokens||0;
 return {schema:1,startedAt:session.startedAt,requests:session.sent.length,claimed:session.claimed||0,bytes:session.bytes||0,estimatedTokens,warningThreshold:threshold,warning:estimatedTokens>=threshold,method:'utf8-json-bytes-divided-by-four'};
}
export function buildHandoff(value:RunnerState|null|undefined){
 const state=value as HandoffState|null|undefined;
 if(state?.schema!==2||!['NEXT_READY','STOPPED','EXPIRED','INTERRUPTED','HUMAN_REQUIRED','CI_FAILED','BLOCKED','PROJECT_COMPLETED'].includes(state.phase))return null;
 return {schema:1,kind:'agent-control-checkpoint',projectId:state.projectId,proposalHash:state.proposalHash,repository:state.repository,baseBranch:state.baseBranch,branch:state.branch,lastVerifiedSha:state.lastCommit||state.base,phase:state.phase,activity:state.activityId?{id:state.activityId,wbs:state.wbs,title:state.title,paths:state.paths||[],base:state.activityBase,observedCommit:state.commit||null,runId:state.runId||null,conclusion:state.conclusion||null}:null,next:state.next?{id:state.next.id,wbs:state.next.wbs,title:state.next.title,mode:state.next.mode}:null,verified:(state.history||[]).map(x=>({activityId:x.activityId,wbs:x.wbs,commit:x.commit||null,runId:x.runId||null,conclusion:x.conclusion})),contextObservation:state.contextObservation||null,continuation:'Informativo. Reconciliar rama y operaciones en vuelo desde Agent Control Center. No autoriza acciones ni reemplaza el plan aprobado. No repetir commits; la sesión nueva requiere autorización explícita.'};
}
