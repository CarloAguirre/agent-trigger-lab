import type {Activity,RunnerState,RunnerSessionInfo,PilotCompletedActivity,PilotRunnerState,GeneralRunnerState,PilotReviewCandidate} from '@agent/contracts';
import type {RoadmapProjection} from '../../planning/projections';

export interface RunnerViewState extends RunnerState {
 activityId?:string;wbs?:string;title?:string;message?:string|null;
 commit?:string|null;lastCommit?:string;runId?:string|null;conclusion?:string|null;
 history?:Array<Pick<PilotCompletedActivity,'activityId'|'wbs'|'title'|'commit'|'runId'|'conclusion'>&{evidence?:string;localCd?:GeneralRunnerState['localCd'];claudeLocal?:GeneralRunnerState['claudeLocal']}>;
 next?:GeneralRunnerState['next']|PilotRunnerState['next'];
 reconcileOnly?:boolean;contractVerified?:boolean;canResumeDependency?:boolean;
 reviewCandidates?:PilotReviewCandidate[];
 resolvedBlockers?:PilotRunnerState['resolvedBlockers'];
 dependencyReview?:PilotRunnerState['dependencyReview'];
 repairAttempts?:GeneralRunnerState['repairAttempts'];
 contextObservation?:unknown;
 localCd?:GeneralRunnerState['localCd'];
 claudeLocalRequired?:true;
 claudeLocal?:GeneralRunnerState['claudeLocal'];
 integrationPr?:GeneralRunnerState['integrationPr'];
}
export interface SessionView extends RunnerSessionInfo {reason?:string;lastSeen?:string|number;contextObservation?:unknown}
export const runnerLabels:Record<RunnerState['phase'],string>={NEXT_READY:'Siguiente actividad preparada',HUMAN_REQUIRED:'Requiere intervención humana',PROJECT_COMPLETED:'Proyecto completado',PREPARING:'Preparando rama',WAITING_COMMIT:'Esperando desarrollo en ChatGPT',WAITING_CI:'Verificando GitHub Actions',COMPLETED:'Actividad completada',CI_FAILED:'CI no aprobado',BLOCKED:'Ejecución bloqueada',STOPPED:'Detenida',EXPIRED:'Tiempo límite alcanzado',INTERRUPTED:'Seguimiento interrumpido'};
interface Observation {estimatedTokens:number;claimed:number;requests:number;bytes:number;warningThreshold:number;warning:boolean}
export function readObservation(value:unknown):Observation|null{
 if(!value||typeof value!=='object')return null;
 const v=value as Record<string,unknown>;
 const {estimatedTokens,claimed,requests,bytes,warningThreshold,warning}=v;
 if(typeof estimatedTokens!=='number'||typeof claimed!=='number'||typeof requests!=='number'||typeof bytes!=='number'||typeof warningThreshold!=='number'||typeof warning!=='boolean')return null;
 if(![estimatedTokens,claimed,requests,bytes,warningThreshold].every(n=>Number.isFinite(n)&&n>=0))return null;
 return {estimatedTokens,claimed,requests,bytes,warningThreshold,warning};
}
export function executionLabel(state:RunnerViewState){return state.claudeLocalRequired&&state.phase==='WAITING_COMMIT'?'Esperando desarrollo local en Claude Code':state.claudeLocalRequired&&state.phase==='WAITING_CI'?'Verificando evidencia local':runnerLabels[state.phase]}
export type ActivityExecutionProjection=Omit<RoadmapProjection,'status'>&{status:string};
export function activityExecution(activity:Pick<Activity,'id'>,planning:RoadmapProjection,state:RunnerViewState|null|undefined):ActivityExecutionProjection{
 const history=state?.history?.find(x=>x.activityId===activity.id);
 if(history?.conclusion==='human_accepted')return {...planning,status:'Aceptada por usuario'};
 if(history?.conclusion==='success')return {...planning,status:history.claudeLocal?'CI local aprobado':history.localCd?.status==='PASS'?'CI y CD aprobados':'CI aprobado'};
 if(!state)return planning;
 if(state.activityId===activity.id&&state.localCd?.status==='FAIL')return {...planning,status:'CD local fallido'};
 if(state.activityId===activity.id&&state.localCd===null&&state.phase==='WAITING_CI'&&state.conclusion==='success')return {...planning,status:'Validando CD local'};
 if(state.next?.id===activity.id||state.activityId===activity.id)return {...planning,status:executionLabel(state)||planning.status};
 return planning;
}
