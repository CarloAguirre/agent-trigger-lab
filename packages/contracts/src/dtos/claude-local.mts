import {isRepository,isSha} from '../policies/project-policy.mjs';
import {unifiedId,unifiedSecret} from '../constraints/unified-link.mjs';
export interface ClaudeLocalScope {projectId:string;activityId:string;proposalHash:string;repository:string;branch:string;base:string;commit:string}
export type ClaudeTdd='not-applicable'|'test-first-red'|'test-first-green'|'no-test-first-change';
export interface ClaudeLocalEvidence extends ClaudeLocalScope {
 source:'CLAUDE_LOCAL';profile:'npm-build-test'|'npm-build-test-unlocked';completedAt:number;attempts:number;tdd:ClaudeTdd;
 steps:{name:'install'|'build'|'test';exitCode:0;durationMs:number}[];
}
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const scopeKeys=['projectId','activityId','proposalHash','repository','branch','base','commit'] as const;
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function scope(v:Record<string,unknown>){return unifiedId(v.projectId)&&typeof v.activityId==='string'&&v.activityId.length>0&&v.activityId.length<=300&&unifiedSecret(v.proposalHash)&&isRepository(v.repository)&&v.branch==='experiment/project-'+v.projectId&&isSha(v.base)&&isSha(v.commit)&&v.base!==v.commit}
export function validClaudeLocalScope(v:unknown):v is ClaudeLocalScope{const x=object(v);return exact(x,scopeKeys)&&scope(x)}
export function validClaudeLocalEvidence(v:unknown):v is ClaudeLocalEvidence{
 const x=object(v);return exact(x,[...scopeKeys,'source','profile','completedAt','attempts','tdd','steps'])&&scope(x)&&x.source==='CLAUDE_LOCAL'&&(x.profile==='npm-build-test'||x.profile==='npm-build-test-unlocked')&&typeof x.completedAt==='number'&&Number.isSafeInteger(x.completedAt)&&x.completedAt>0&&typeof x.attempts==='number'&&Number.isSafeInteger(x.attempts)&&x.attempts>=1&&x.attempts<=3&&['not-applicable','test-first-red','test-first-green','no-test-first-change'].includes(String(x.tdd))&&Array.isArray(x.steps)&&x.steps.length===3&&x.steps.every((s,i)=>{const step=object(s);return exact(step,['name','exitCode','durationMs'])&&step.name===['install','build','test'][i]&&step.exitCode===0&&typeof step.durationMs==='number'&&Number.isSafeInteger(step.durationMs)&&step.durationMs>=0});
}
export function matchesClaudeLocalEvidence(v:unknown,s:ClaudeLocalScope):v is ClaudeLocalEvidence{return validClaudeLocalEvidence(v)&&validClaudeLocalScope(s)&&scopeKeys.every(k=>v[k]===s[k])}
