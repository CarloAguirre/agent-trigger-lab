import type {AgentSlot,MultiExecutionSnapshot,MultiWaiting,MultiRemoteIntent} from '@agent/contracts';
import {multiAgentRequest} from '../../../shared/services/http-client';
export interface Status {state:string;snapshot:MultiExecutionSnapshot|null;waiting?:string;agents?:AgentSlot[];blocked?:MultiWaiting[];pendingRemote?:MultiRemoteIntent[];sessionRevocationConfirmed?:boolean|null;expiresAt?:number;failure?:{stage:string;reason:string;at:number}|null}
export interface Launch {agentId:string;provider:'chatgpt';sessionId:string;prompt:string}
export interface PlayReply {projectId:string;executionId:string;expiresAt:number;launches:Launch[]}

export const getMultiAgentStatus=(id:string)=>multiAgentRequest<Status>(id);
export const callMultiAgent=<T>(id:string,kind:'play'|'stop'|'accept-human',data:unknown)=>multiAgentRequest<T>(id,kind,data);

export const issueHostProbe=(id:string,provider:'chatgpt'|'claude')=>multiAgentRequest<import('@agent/contracts').HostProbeLaunch>(id,'probe-issue',{provider});
export const getHostProbe=(id:string)=>multiAgentRequest<import('@agent/contracts').HostProbeStatus|null>(id,'probe-status',{});
export const cancelHostProbe=(id:string)=>multiAgentRequest<{cancelled:true}>(id,'probe-cancel',{});
