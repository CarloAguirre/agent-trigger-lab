// Only confirmed server states dismiss the waiting UI; copying is purely local.
import type {PlanningJob,RunnerState,RunnerSessionInfo,GeneralRunnerState} from '@agent/contracts';

export type LaunchPhase='preparing'|'waiting'|null;
export interface PlanningLaunchInput {launching?:boolean;job?:Pick<PlanningJob,'phase'>|null}
export interface ExecutionLaunchState {phase:RunnerState['phase'];reconcileOnly?:GeneralRunnerState['reconcileOnly']}
export interface ExecutionLaunchInput {launching?:boolean;state?:ExecutionLaunchState|null;session?:RunnerSessionInfo['phase']|null;sessionInfo?:Pick<RunnerSessionInfo,'authorizationPending'>|null;ticket?:unknown;awaitingActivation?:boolean}
export interface ActivationInput {action:string;runner?:ExecutionLaunchState|null;session?:ExecutionLaunchInput['session'];sessionInfo?:ExecutionLaunchInput['sessionInfo'];ticket?:unknown}
export const validLaunchCode=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function planningLaunch(channel:PlanningLaunchInput):LaunchPhase{
 if(channel.launching)return 'preparing';
 return channel.job?.phase==='WAITING_CHAT'?'waiting':null;
}
export function executionLaunch(runner:ExecutionLaunchInput):LaunchPhase{
 if(runner.launching)return 'preparing';
 const s=runner.state;
 if(s?.phase!=='WAITING_COMMIT'||s.reconcileOnly||runner.session==='ACTIVE')return null;
 return runner.awaitingActivation||runner.sessionInfo?.authorizationPending===true||validLaunchCode(runner.ticket)?'waiting':null;
}
export function nextActivation(previous:boolean,{action,runner,session,sessionInfo,ticket}:ActivationInput):boolean{
 if(runner?.phase!=='WAITING_COMMIT'||runner.reconcileOnly||session==='ACTIVE')return false;
 if(action==='status')return previous||sessionInfo?.authorizationPending===true||validLaunchCode(ticket);
 return validLaunchCode(ticket);
}
export function availableLaunchCode(runner:ExecutionLaunchInput):string{
 if(runner.session==='ACTIVE'||['UNAVAILABLE','STOPPED','EXPIRED'].some(phase=>phase===runner.session)||runner.sessionInfo?.authorizationPending===false)return '';
 return validLaunchCode(runner.ticket)?runner.ticket:'';
}
