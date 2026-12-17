import type {UnifiedLaunchPhase,UnifiedLaunchStatus,UnifiedLaunchScope,ExecutionProfile,UnifiedLaunchRequest} from '../dtos/unified-launch.mjs';
import type {PlanningContext,PlannerState} from '../dtos/planning.mjs';
import {validGeneralContext,safePath,isPrototypePath} from '../policies/project-policy.mjs';
export const UNIFIED_PLANNING_BYTES=150000;
export const UNIFIED_LINK_PATH='/internal/unified-workspace';
export const unifiedId=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export const unifiedSecret=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const phases:readonly UnifiedLaunchPhase[]=['WAITING_LINK','LINKED','PLAN_VALIDATED','RUNNING','PAUSED','STOPPED','EXPIRED'];
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function validExecutionProfile(v:unknown):v is ExecutionProfile{return exact(v,['agent','localCd','integrationPr',...(v&&typeof v==='object'&&Object.hasOwn(v,'maxAgents')?['maxAgents']:[]),...(v&&typeof v==='object'&&Object.hasOwn(v,'efficiency')?['efficiency']:[]),...(v&&typeof v==='object'&&Object.hasOwn(v,'postgres')?['postgres']:[]),...(v&&typeof v==='object'&&Object.hasOwn(v,'parallel')?['parallel']:[])])&&(v.agent==='DESKTOP'||v.agent==='CLAUDE')&&typeof v.localCd==='boolean'&&typeof v.integrationPr==='boolean'&&(v.agent!=='CLAUDE'||!v.localCd)&&(!Object.hasOwn(v,'maxAgents')||v.agent==='CLAUDE'&&typeof v.maxAgents==='number'&&Number.isInteger(v.maxAgents)&&v.maxAgents>=2&&v.maxAgents<=5)&&(!Object.hasOwn(v,'efficiency')||v.agent==='CLAUDE'&&(v.efficiency==='ECONOMY'||v.efficiency==='DEEP'))&&(!Object.hasOwn(v,'postgres')||v.agent==='CLAUDE'&&v.postgres===true)&&(!Object.hasOwn(v,'parallel')||v.agent==='CLAUDE'&&v.parallel===true&&typeof v.maxAgents==='number'&&v.maxAgents>=2)}
export function validLaunchSelection(v:unknown):v is UnifiedLaunchRequest{return exact(v,[])||exact(v,['profile'])&&validExecutionProfile(v.profile)}
export function executionProfileOf(state:Record<string,unknown>):ExecutionProfile{return {agent:state.claudeLocalRequired===true?'CLAUDE':'DESKTOP',localCd:state.localCdRequired===true,integrationPr:state.integrationPrRequired===true,...(state.claudeLocalRequired===true&&typeof state.maxAgents==='number'&&Number.isInteger(state.maxAgents)&&state.maxAgents>=2&&state.maxAgents<=5?{maxAgents:state.maxAgents}:{}),...(state.claudeLocalRequired===true&&(state.efficiency==='ECONOMY'||state.efficiency==='DEEP')?{efficiency:state.efficiency}:{}),...(state.claudeLocalRequired===true&&state.postgresRequired===true?{postgres:true as const}:{}),...(state.claudeLocalRequired===true&&state.parallelRequired===true&&typeof state.maxAgents==='number'&&state.maxAgents>=2?{parallel:true as const}:{})}}
export function validUnifiedStatus(v:unknown):v is UnifiedLaunchStatus{
 return exact(v,['launchId','projectId','phase','version','expiresAt','proposalHash',...(v&&typeof v==='object'&&Object.hasOwn(v,'profile')?['profile']:[])])&&(!Object.hasOwn(v,'profile')||validExecutionProfile(v.profile))&&unifiedId(v.launchId)&&unifiedId(v.projectId)&&typeof v.phase==='string'&&phases.some(p=>p===v.phase)&&typeof v.version==='number'&&Number.isSafeInteger(v.version)&&v.version>=0&&typeof v.expiresAt==='number'&&Number.isSafeInteger(v.expiresAt)&&v.expiresAt>0&&(v.proposalHash===null||unifiedSecret(v.proposalHash));
}
export type UnifiedLinkRequest={action:'link';launchId:string;bootstrap:string}|{action:'status'|'context'|'start'|'stop';launchId:string;session:string}|{action:'submit';launchId:string;session:string;proposal:unknown};
export function validUnifiedLinkRequest(v:unknown):v is UnifiedLinkRequest{
 if(exact(v,['action','launchId','bootstrap']))return v.action==='link'&&unifiedId(v.launchId)&&unifiedSecret(v.bootstrap);
 if(exact(v,['action','launchId','session']))return (v.action==='status'||v.action==='context'||v.action==='start'||v.action==='stop')&&unifiedId(v.launchId)&&unifiedSecret(v.session);
 if(exact(v,['action','launchId','session','proposal']))return v.action==='submit'&&unifiedId(v.launchId)&&unifiedSecret(v.session)&&exact(v.proposal,['contextHash','activities'])&&unifiedSecret(v.proposal.contextHash)&&Array.isArray(v.proposal.activities)&&v.proposal.activities.length>0&&v.proposal.activities.length<=100;
 return false;
}
export interface UnifiedLinkReply {status:UnifiedLaunchStatus;session:string}
export function validUnifiedLinkReply(v:unknown):v is UnifiedLinkReply{
 return exact(v,['status','session'])&&validUnifiedStatus(v.status)&&(v.status.phase==='LINKED'||v.status.phase==='PLAN_VALIDATED'&&unifiedSecret(v.status.proposalHash))&&unifiedSecret(v.session);
}

export interface UnifiedPlanningContext {context:PlanningContext;scope:UnifiedLaunchScope}
// Wire envelope guard. Domain validation of the original immutable snapshot and
// full proposal remains the responsibility of the backend policy.
export function validUnifiedPlanningContext(v:unknown):v is UnifiedPlanningContext{
 if(!exact(v,['context','scope'])||!validGeneralContext(v.context)||!exact(v.context,['schema','projectId','projectName','edtSha','repository','methodology','activities','assumptions','stages','contextHash'])||!unifiedId(v.context.projectId)||!exact(v.scope,['files','directories','maxAgentActivities']))return false;
 const {files,directories,maxAgentActivities}=v.scope;
 return Array.isArray(files)&&Array.isArray(directories)&&files.length+directories.length>0&&files.length+directories.length<=200&&files.every(safePath)&&directories.every(safePath)&&new Set(files).size===files.length&&new Set(directories).size===directories.length&&typeof maxAgentActivities==='number'&&Number.isSafeInteger(maxAgentActivities)&&maxAgentActivities>=1&&maxAgentActivities<=100;
}

// An abandoned context is not a reviewed plan. Preserve its immutable
// revision; the unified launch will prepare and stage a separate snapshot.
export function canPrepareUnifiedLaunch(state:PlannerState|null):boolean{
 return state===null||(state.phase==='CONTEXT_READY'&&!state.plan&&!state.reviewedAt);
}

// Shared pure scope predicate. The API independently validates the grant.
export function withinUnifiedScope(scope:UnifiedLaunchScope,path:unknown):boolean{
 return safePath(path)&&!isPrototypePath(path)&&(scope.files.includes(path)||scope.directories.some(d=>path.startsWith(d+'/')));
}

// Private relay response only. Activity ticket never enters the UI or prompt.
export interface UnifiedExecutionStart {status:UnifiedLaunchStatus;ticket:string|null;runnerPhase:string}
export function validUnifiedExecutionStart(v:unknown):v is UnifiedExecutionStart{
 return exact(v,['status','ticket','runnerPhase'])&&validUnifiedStatus(v.status)&&v.status.phase==='RUNNING'&&typeof v.runnerPhase==='string'&&v.runnerPhase.length>0&&v.runnerPhase.length<=40&&(v.runnerPhase==='WAITING_COMMIT'?unifiedSecret(v.ticket):v.ticket===null);
}

// Only states with a durable reviewed plan and a previously stopped runner
// may receive fresh execution authorization. The API also checks provenance.
export function canResumeUnifiedRunner(phase:unknown):boolean{
 return typeof phase==='string'&&['INTERRUPTED','STOPPED','EXPIRED','NEXT_READY'].includes(phase);
}
