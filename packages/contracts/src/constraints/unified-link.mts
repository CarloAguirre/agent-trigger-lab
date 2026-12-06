import type {UnifiedLaunchPhase,UnifiedLaunchStatus} from '../dtos/unified-launch.mjs';
export const UNIFIED_LINK_PATH='/internal/unified-workspace';
export const unifiedId=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export const unifiedSecret=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const phases:readonly UnifiedLaunchPhase[]=['WAITING_LINK','LINKED','PLAN_VALIDATED','RUNNING','PAUSED','STOPPED','EXPIRED'];
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function validUnifiedStatus(v:unknown):v is UnifiedLaunchStatus{
 return exact(v,['launchId','projectId','phase','version','expiresAt','proposalHash'])&&unifiedId(v.launchId)&&unifiedId(v.projectId)&&typeof v.phase==='string'&&phases.some(p=>p===v.phase)&&typeof v.version==='number'&&Number.isSafeInteger(v.version)&&v.version>=0&&typeof v.expiresAt==='number'&&Number.isSafeInteger(v.expiresAt)&&v.expiresAt>0&&(v.proposalHash===null||unifiedSecret(v.proposalHash));
}
export type UnifiedLinkRequest={action:'link';launchId:string;bootstrap:string}|{action:'status';launchId:string;session:string};
export function validUnifiedLinkRequest(v:unknown):v is UnifiedLinkRequest{
 if(exact(v,['action','launchId','bootstrap']))return v.action==='link'&&unifiedId(v.launchId)&&unifiedSecret(v.bootstrap);
 if(exact(v,['action','launchId','session']))return v.action==='status'&&unifiedId(v.launchId)&&unifiedSecret(v.session);
 return false;
}
export interface UnifiedLinkReply {status:UnifiedLaunchStatus;session:string}
export function validUnifiedLinkReply(v:unknown):v is UnifiedLinkReply{
 return exact(v,['status','session'])&&validUnifiedStatus(v.status)&&v.status.phase==='LINKED'&&unifiedSecret(v.session);
}
