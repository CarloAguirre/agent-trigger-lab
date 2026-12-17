import {isRepository,isSha} from '../policies/project-policy.mjs';
import {unifiedId,unifiedSecret} from '../constraints/unified-link.mjs';
export interface ClaudeLocalScope {projectId:string;activityId:string;proposalHash:string;repository:string;branch:string;base:string;commit:string;verificationOnly?:true}
export type ClaudeTdd='not-applicable'|'test-first-red'|'test-first-green'|'no-test-first-change'|'recovered-unverified';
export interface VisualResult {scenario:string;width:number;height:number;differentPixels:number;totalPixels:number}
export interface VisualRecheck {scenario:string;width:number;referencePixels:number;actualPixels:number;differentPixels:number}
export interface VisualEffectiveResult extends VisualResult {effectivePixels:number}
export interface VisualEffectiveRecheck extends VisualRecheck {effectivePixels:number}
export type VisualEvidence={schema:1;artifactId:string;results:VisualResult[]}|{schema:2;artifactId:string;results:VisualResult[];rechecks:VisualRecheck[]}|{schema:3;artifactId:string;results:VisualEffectiveResult[];rechecks:VisualEffectiveRecheck[]};
// Integer arithmetic: global 9 ppm, individual 20 ppm. No rounding to pass.
export const visualTolerance=Object.freeze({globalPpm:9,individualPpm:20});
// Independent cap on pixels eligible for the one-unit RGB edge exception.
export const visualEdgePolicy=Object.freeze({maxDelta:1,maxIgnoredPpm:100,minContrast:16});
const effective=(r:VisualResult|VisualRecheck|undefined)=>r?'effectivePixels' in r?Number(r.effectivePixels):r.differentPixels:0;
export function visualSummary(proof:VisualEvidence){
 const repeats=new Map<string,VisualRecheck|VisualEffectiveRecheck>(proof.schema!==1?proof.rechecks.map(r=>[r.scenario+':'+r.width,r] as const):[]);
 const rows=proof.results.map(r=>{const repeat=repeats.get(r.scenario+':'+r.width);return {...r,worstExactPixels:Math.max(r.differentPixels,repeat?.differentPixels??0),worstPixels:Math.max(effective(r),effective(repeat))}});
 const totalPixels=rows.reduce((n,r)=>n+r.totalPixels,0),differentPixels=rows.reduce((n,r)=>n+r.worstPixels,0),exactDifferentPixels=rows.reduce((n,r)=>n+r.worstExactPixels,0);
 const failed=rows.filter(r=>r.worstPixels*1_000_000>r.totalPixels*(proof.schema===1?0:visualTolerance.individualPpm));
 const unstable=proof.schema!==1?proof.rechecks.filter(r=>{const row=rows.find(x=>x.scenario===r.scenario&&x.width===r.width);return !row||Math.max(r.referencePixels,r.actualPixels)*1_000_000>row.totalPixels*visualTolerance.individualPpm}):[];
 const globalPass=differentPixels*1_000_000<=totalPixels*(proof.schema===1?0:visualTolerance.globalPpm);
 return {rows,totalPixels,differentPixels,exactDifferentPixels,failed,unstable,globalPass,pass:globalPass&&!failed.length&&!unstable.length,similarity:totalPixels?100*(1-differentPixels/totalPixels):0,exactSimilarity:totalPixels?100*(1-exactDifferentPixels/totalPixels):0};
}
export const visualViewports=[{width:1440,height:900},{width:768,height:1024},{width:390,height:844}] as const;
function validEffective(value:unknown,raw:number,total:number){return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=raw&&(raw-value)*1_000_000<=total*visualEdgePolicy.maxIgnoredPpm}
export function validVisualEvidence(value:unknown,requirePass=true):value is VisualEvidence{
 const x=object(value);
 if(!exact(x,x.schema===2||x.schema===3?['schema','artifactId','results','rechecks']:['schema','artifactId','results'])||!(x.schema===1||x.schema===2||x.schema===3)||!unifiedId(x.artifactId)||!Array.isArray(x.results)||x.results.length<3||x.results.length>24)return false;
 const seen=new Set<string>(),scenarios=new Set<string>();
 for(const raw of x.results){const r=object(raw);
  if(!exact(r,['scenario','width','height','differentPixels','totalPixels',...(x.schema===3?['effectivePixels']:[])])||typeof r.scenario!=='string'||! /^[a-z][a-z0-9-]{0,39}$/.test(r.scenario)||!visualViewports.some(v=>v.width===r.width&&v.height===r.height)||typeof r.width!=='number'||typeof r.height!=='number'||r.totalPixels!==r.width*r.height||typeof r.differentPixels!=='number'||!Number.isSafeInteger(r.differentPixels)||r.differentPixels<0||r.differentPixels>Number(r.totalPixels))return false;
  if(x.schema===3&&!validEffective(r.effectivePixels,r.differentPixels,Number(r.totalPixels)))return false;
  const key=r.scenario+':'+r.width;if(seen.has(key))return false;seen.add(key);scenarios.add(r.scenario);
 }
 if(!scenarios.has('initial')||x.results.length!==scenarios.size*visualViewports.length)return false;
 if(x.schema===2||x.schema===3){
  if(!Array.isArray(x.rechecks))return false;
  const required=new Map((x.results as VisualResult[]).filter(r=>r.differentPixels>0).map(r=>[r.scenario+':'+r.width,r]));
  if(x.rechecks.length!==required.size)return false;
  for(const raw of x.rechecks){const r=object(raw),key=String(r.scenario)+':'+String(r.width),row=required.get(key);
   if(!row||!exact(r,['scenario','width','referencePixels','actualPixels','differentPixels',...(x.schema===3?['effectivePixels']:[])])||r.scenario!==row.scenario||r.width!==row.width||![r.referencePixels,r.actualPixels,r.differentPixels].every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=row.totalPixels))return false;
   if(x.schema===3&&!validEffective(r.effectivePixels,Number(r.differentPixels),row.totalPixels))return false;
   required.delete(key);
  }
 }
 return !requirePass||visualSummary(value as VisualEvidence).pass;
}
export interface PostgresEvidence {schema:1;engine:'postgresql';migrationCount:number;migrationHash:string;seeded:boolean;developmentReady:true;validation:'isolated-database'}
export interface ClaudeLocalEvidence extends ClaudeLocalScope {
 source:'CLAUDE_LOCAL';profile:'npm-build-test'|'npm-build-test-unlocked';completedAt:number;attempts:number;tdd:ClaudeTdd;
 visual?:VisualEvidence;
 postgres?:PostgresEvidence;
 steps:{name:'install'|'build'|'test';exitCode:0;durationMs:number}[];
}
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const scopeKeys=['projectId','activityId','proposalHash','repository','branch','base','commit'] as const;
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function scope(v:Record<string,unknown>){return unifiedId(v.projectId)&&typeof v.activityId==='string'&&v.activityId.length>0&&v.activityId.length<=300&&unifiedSecret(v.proposalHash)&&isRepository(v.repository)&&v.branch==='experiment/project-'+v.projectId&&isSha(v.base)&&isSha(v.commit)&&(v.base===v.commit?v.verificationOnly===true:!Object.hasOwn(v,'verificationOnly'))}
export function validClaudeLocalScope(v:unknown):v is ClaudeLocalScope{const x=object(v);return exact(x,[...scopeKeys,...(Object.hasOwn(x,'verificationOnly')?['verificationOnly']:[])])&&scope(x)}
export function validPostgresEvidence(v:unknown):v is PostgresEvidence{const x=object(v);return exact(x,['schema','engine','migrationCount','migrationHash','seeded','developmentReady','validation'])&&x.schema===1&&x.engine==='postgresql'&&typeof x.migrationCount==='number'&&Number.isSafeInteger(x.migrationCount)&&x.migrationCount>=0&&x.migrationCount<=100&&unifiedSecret(x.migrationHash)&&typeof x.seeded==='boolean'&&x.developmentReady===true&&x.validation==='isolated-database'}
export function validClaudeLocalEvidence(v:unknown):v is ClaudeLocalEvidence{
 const x=object(v);return exact(x,[...scopeKeys,...(Object.hasOwn(x,'verificationOnly')?['verificationOnly']:[]),'source','profile','completedAt','attempts','tdd','steps',...(Object.hasOwn(x,'visual')?['visual']:[]),...(Object.hasOwn(x,'postgres')?['postgres']:[])])&&(!Object.hasOwn(x,'postgres')||validPostgresEvidence(x.postgres))&&(!Object.hasOwn(x,'visual')||validVisualEvidence(x.visual))&&scope(x)&&x.source==='CLAUDE_LOCAL'&&(x.profile==='npm-build-test'||x.profile==='npm-build-test-unlocked')&&typeof x.completedAt==='number'&&Number.isSafeInteger(x.completedAt)&&x.completedAt>0&&typeof x.attempts==='number'&&Number.isSafeInteger(x.attempts)&&(x.verificationOnly===true?x.attempts===0&&x.tdd==='not-applicable':x.attempts>=1)&&['not-applicable','test-first-red','test-first-green','no-test-first-change','recovered-unverified'].includes(String(x.tdd))&&Array.isArray(x.steps)&&x.steps.length===3&&x.steps.every((s,i)=>{const step=object(s);return exact(step,['name','exitCode','durationMs'])&&step.name===['install','build','test'][i]&&step.exitCode===0&&typeof step.durationMs==='number'&&Number.isSafeInteger(step.durationMs)&&step.durationMs>=0});
}
export function matchesClaudeLocalEvidence(v:unknown,s:ClaudeLocalScope):v is ClaudeLocalEvidence{return validClaudeLocalEvidence(v)&&validClaudeLocalScope(s)&&scopeKeys.every(k=>v[k]===s[k])&&v.verificationOnly===s.verificationOnly}
