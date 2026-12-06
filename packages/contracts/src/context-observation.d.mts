import type {RunnerState} from './index.mjs';
export function contextWarningThreshold(value:unknown):number;
export function observePayload(value:unknown):{bytes:number;estimatedTokens:number};
export function contextObservation(session:{estimatedTokens?:number;startedAt:string|number;sent:readonly unknown[];claimed?:number;bytes?:number},threshold:number):{schema:number;startedAt:string|number;requests:number;claimed:number;bytes:number;estimatedTokens:number;warningThreshold:number;warning:boolean;method:string};
export function buildHandoff(state:RunnerState|null|undefined):object|null;
