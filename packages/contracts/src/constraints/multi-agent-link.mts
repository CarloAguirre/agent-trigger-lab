import type {MultiAgentBinding,MultiAuthorizedActivity} from '../dtos/multi-agent.mjs';
import {isRepository,isSha,validPaths} from '../policies/project-policy.mjs';
export const MULTI_ADMIN_PATH='/multi-agent-v90';
export const MULTI_CLAIM_PATH='/internal/multi-agent-v90/claim';
export const MULTI_LINK_BYTES=25000;
export const multiUuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export const multiSecret=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const keys=['projectId','executionId','proposalHash','repository','agentId','provider'];
const str=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
const strings=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=100&&v.every(x=>str(x,2000));
export function validMultiBinding(v:unknown):v is MultiAgentBinding{
 return exact(v,keys)&&multiUuid(v.projectId)&&multiUuid(v.executionId)&&multiSecret(v.proposalHash)&&isRepository(v.repository)&&typeof v.agentId==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v.agentId)&&['chatgpt','claude','codex'].includes(String(v.provider));
}
export function validMultiAuthorizedActivity(v:unknown):v is MultiAuthorizedActivity{
 if(!exact(v,[...keys,'lease','activity'])||!validMultiBinding(Object.fromEntries(keys.map(k=>[k,v[k]]))))return false;
 const l=v.lease,a=v.activity;
 return exact(l,['leaseId','activityId','agentId','attempt','baseSha','branch','expiresAt'])&&exact(a,['id','mode','paths','objective','dependencies','blockers','validation','acceptance','principles'])&&multiUuid(l.leaseId)&&str(l.activityId,240)&&l.agentId===v.agentId&&Number.isSafeInteger(l.attempt)&&Number(l.attempt)>0&&isSha(l.baseSha)&&typeof l.branch==='string'&&l.branch.startsWith('experiment/activity-'+String(v.projectId)+'/')&&/^[a-f0-9]{64}\/[1-9][0-9]*$/.test(l.branch.slice(('experiment/activity-'+String(v.projectId)+'/').length))&&Number.isSafeInteger(l.expiresAt)&&Number(l.expiresAt)>0&&a.id===l.activityId&&a.mode==='AGENT'&&validPaths(a.paths)&&str(a.objective,2000)&&str(a.validation,2000)&&strings(a.dependencies)&&strings(a.acceptance)&&strings(a.principles)&&Array.isArray(a.blockers)&&a.blockers.length===0;
}
