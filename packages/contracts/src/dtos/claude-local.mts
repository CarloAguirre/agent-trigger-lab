import {isRepository,isSha} from '../policies/project-policy.mjs';
import {unifiedId,unifiedSecret} from '../constraints/unified-link.mjs';
export interface ClaudeLocalScope {projectId:string;activityId:string;proposalHash:string;repository:string;branch:string;base:string;commit:string}
export type ClaudeTdd='not-applicable'|'test-first-red'|'test-first-green'|'no-test-first-change'|'recovered-unverified';
export interface VisualResult {scenario:string;width:number;height:number;differentPixels:number;totalPixels:number}
export interface VisualEvidence {schema:1;artifactId:string;results:VisualResult[]}
export const visualViewports=[{width:1440,height:900},{width:768,height:1024},{width:390,height:844}] as const;
export function validVisualEvidence(value:unknown,requirePass=true):value is VisualEvidence{
 const x=object(value);
 if(!exact(x,['schema','artifactId','results'])||x.schema!==1||!unifiedId(x.artifactId)||!Array.isArray(x.results)||x.results.length<3||x.results.length>24)return false;
 const seen=new Set<string>(),scenarios=new Set<string>();
 for(const raw of x.results){const r=object(raw);
  if(!exact(r,['scenario','width','height','differentPixels','totalPixels'])||typeof r.scenario!=='string'||! /^[a-z][a-z0-9-]{0,39}$/.test(r.scenario)||!visualViewports.some(v=>v.width===r.width&&v.height===r.height)||typeof r.width!=='number'||typeof r.height!=='number'||r.totalPixels!==r.width*r.height||typeof r.differentPixels!=='number'||!Number.isSafeInteger(r.differentPixels)||r.differentPixels<0||r.differentPixels>Number(r.totalPixels)||requirePass&&r.differentPixels!==0)return false;
  const key=r.scenario+':'+r.width;if(seen.has(key))return false;seen.add(key);scenarios.add(r.scenario);
 }
 return scenarios.has('initial')&&x.results.length===scenarios.size*visualViewports.length;
}
export interface ClaudeLocalEvidence extends ClaudeLocalScope {
 source:'CLAUDE_LOCAL';profile:'npm-build-test'|'npm-build-test-unlocked';completedAt:number;attempts:number;tdd:ClaudeTdd;
 visual?:VisualEvidence;
 steps:{name:'install'|'build'|'test';exitCode:0;durationMs:number}[];
}
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const scopeKeys=['projectId','activityId','proposalHash','repository','branch','base','commit'] as const;
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function scope(v:Record<string,unknown>){return unifiedId(v.projectId)&&typeof v.activityId==='string'&&v.activityId.length>0&&v.activityId.length<=300&&unifiedSecret(v.proposalHash)&&isRepository(v.repository)&&v.branch==='experiment/project-'+v.projectId&&isSha(v.base)&&isSha(v.commit)&&v.base!==v.commit}
export function validClaudeLocalScope(v:unknown):v is ClaudeLocalScope{const x=object(v);return exact(x,scopeKeys)&&scope(x)}
export function validClaudeLocalEvidence(v:unknown):v is ClaudeLocalEvidence{
 const x=object(v);return exact(x,[...scopeKeys,'source','profile','completedAt','attempts','tdd','steps',...(Object.hasOwn(x,'visual')?['visual']:[])])&&(!Object.hasOwn(x,'visual')||validVisualEvidence(x.visual))&&scope(x)&&x.source==='CLAUDE_LOCAL'&&(x.profile==='npm-build-test'||x.profile==='npm-build-test-unlocked')&&typeof x.completedAt==='number'&&Number.isSafeInteger(x.completedAt)&&x.completedAt>0&&typeof x.attempts==='number'&&Number.isSafeInteger(x.attempts)&&x.attempts>=1&&x.attempts<=3&&['not-applicable','test-first-red','test-first-green','no-test-first-change','recovered-unverified'].includes(String(x.tdd))&&Array.isArray(x.steps)&&x.steps.length===3&&x.steps.every((s,i)=>{const step=object(s);return exact(step,['name','exitCode','durationMs'])&&step.name===['install','build','test'][i]&&step.exitCode===0&&typeof step.durationMs==='number'&&Number.isSafeInteger(step.durationMs)&&step.durationMs>=0});
}
export function matchesClaudeLocalEvidence(v:unknown,s:ClaudeLocalScope):v is ClaudeLocalEvidence{return validClaudeLocalEvidence(v)&&validClaudeLocalScope(s)&&scopeKeys.every(k=>v[k]===s[k])}
