import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join,dirname} from 'node:path';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
export const REPO='CarloAguirre/agent-trigger-lab';
export const BRANCH='experiment/v61-live-fixture';
export const BASE='9b0f4a8dcc4751322af3008b3e36d1988d50d675';
export const FILE='lab/v6/discount.mjs';
export const OLD='Math.round(subtotalCents * discountPercent / 100)';
export const FIX='Number((BigInt(subtotalCents) * BigInt(100 - discountPercent) + 50n) / 100n)';
export const statePath=join(homedir(),'.agent-trigger-lab','v61-state.json');
export const isSha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
export const isRun=x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x);
export const cases=[
 ['standard',10000,20,8000,2000],['zero-discount',10000,0,10000,0],
 ['full-discount',10000,100,0,10000],['rounding',999,15,849,150],['zero-subtotal',0,25,0,0]
];
export function evidence(run,artifact,log,id,sha,passing){
 if(!isRun(id)||!isSha(sha)||String(run.id)!==id||run.head_sha!==sha||
 run.head_branch!==BRANCH||run.repository?.full_name!==REPO||run.path!=='.github/workflows/ci.yml'||
 !['push','workflow_dispatch'].includes(run.event)||run.run_attempt!==1||run.status!=='completed'||
 run.conclusion!==(passing?'success':'failure')||artifact.source!=='github-actions'||
 artifact.runId!==id||artifact.sha!==sha||artifact.outcome!==(passing?'success':'failure'))throw Error('CI identity/outcome mismatch');
 const rows=log.split(/\r?\n/).filter(l=>l.includes('LAB-V6 {')).map(l=>JSON.parse(l.slice(l.indexOf('LAB-V6 {')+7).trim()));
 if(rows.length!==cases.length)throw Error('Missing or repeated fixture markers');
 for(const [name,subtotal,percent,expected,failed] of cases){
  const matches=rows.filter(r=>r.name===name);
  if(matches.length!==1||matches[0].subtotal!==subtotal||matches[0].percent!==percent||matches[0].expected!==expected||matches[0].actual!==(passing?expected:failed))throw Error('Fixture marker mismatch: '+name);
 }
 const total=n=>log.split(/\r?\n/).some(l=>l.trimEnd().endsWith(n));
 if(!total('# tests 18')||!total('# pass '+(passing?18:14))||!total('# fail '+(passing?0:4)))throw Error('Unexpected QA totals');
 return {runId:id,sha,conclusion:run.conclusion,tests:18,pass:passing?18:14,fail:passing?0:4,rows:cases.map(([name,subtotal,percent,expected,failed])=>({name,subtotal,percent,expected,actual:passing?expected:failed}))};
}
export function proposal(base,expression){
 if(base!==BASE||expression!==FIX)throw Error('Only the reviewed synthetic fixture repair is allowed');
 const hash=createHash('sha256').update(JSON.stringify({repo:REPO,branch:BRANCH,base,file:FILE,old:OLD,expression})).digest('hex');
 return {expression,hash};
}
export function patch(source,expression){
 if(expression!==FIX||typeof source!=='string'||source.split(OLD).length!==2)throw Error('Unexpected source or proposed repair');
 return source.replace(OLD,expression);
}
export const phases=['WAITING_CI','FAILURE_DETECTED','ANALYSIS_REQUESTED','AWAITING_APPROVAL','APPLYING','PATCH_APPLIED','VERIFYING','COMPLETED','STOPPED'];
export function transition(state,from,to,fields={}){
 const edges={WAITING_CI:['FAILURE_DETECTED'],FAILURE_DETECTED:['ANALYSIS_REQUESTED'],ANALYSIS_REQUESTED:['AWAITING_APPROVAL'],AWAITING_APPROVAL:['APPLYING'],APPLYING:['PATCH_APPLIED','STOPPED'],PATCH_APPLIED:['VERIFYING'],VERIFYING:['COMPLETED','STOPPED']};
 if(!state||state.phase!==from||!edges[from]?.includes(to))throw Error('Invalid state transition');
 return {...state,...fields,phase:to,updatedAt:new Date().toISOString()};
}
export function load(){try{return JSON.parse(readFileSync(statePath,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
export function save(state){mkdirSync(dirname(statePath),{recursive:true,mode:0o700});const tmp=statePath+'.tmp';writeFileSync(tmp,JSON.stringify(state,null,2)+'\n',{mode:0o600});renameSync(tmp,statePath);return state;}
export function publicState(s){
 if(!s||!phases.includes(s.phase))return null;
 // Never expose local paths, arbitrary candidate text, credentials or raw logs.
 const report=(r,passing)=>r&&isRun(r.runId)&&isSha(r.sha)?{runId:r.runId,sha:r.sha,conclusion:passing?'success':'failure',tests:18,pass:passing?18:14,fail:passing?0:4,rows:cases.map(([name,subtotal,percent,expected,failed])=>({name,subtotal,percent,expected,actual:passing?expected:failed}))}:null;
 return {phase:s.phase,repository:REPO,branch:BRANCH,file:FILE,base:BASE,failure:report(s.failure,false),verification:report(s.verification,true),patchSha:isSha(s.patchSha)?s.patchSha:null,proposalHash:/^[a-f0-9]{64}$/.test(s.proposal?.hash??'')?s.proposal.hash:null};
}
