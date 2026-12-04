import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REPO,task,gitBlob,correlate,validateProposal,move,publicState} from '../src/repair-v62.mjs';
const raw=JSON.parse(readFileSync(new URL('../tasks/checkout-001.json',import.meta.url),'utf8'));
const t=task(raw),[a,b]=t.paths;
const src=Object.fromEntries(t.paths.map((p,i)=>{const content='export const x='+i+';\n';return [p,{content,sha:gitBlob(content)}]}));
const draft={taskId:t.id,base:t.base,changes:t.paths.map(p=>({path:p,beforeSha:src[p].sha,content:'export const x=42;\n'}))};
function evidence(passing){
 const id='12345',commit=passing?'a'.repeat(40):t.base,conclusion=passing?'success':'failure';
 const run={id:Number(id),head_sha:commit,head_branch:t.branch,repository:{full_name:REPO},path:'.github/workflows/ci.yml',event:'push',run_attempt:1,status:'completed',conclusion};
 const artifact={source:'github-actions',runId:id,sha:commit,outcome:conclusion};
 const rows=t.cases.map((c,i)=>({...c,actual:!passing&&i<3?c.expected+1:c.expected}));
 const n=passing?0:3;
 const log=rows.map(c=>'timestamp # LAB-V62 '+JSON.stringify(c)).concat(['# tests '+t.totalTests,'# pass '+(t.totalTests-n),'# fail '+n]).join('\n');
 return {id,commit,run,artifact,log,passing};
}
const check=f=>correlate(t,f.run,f.artifact,f.log,f.id,f.commit,f.passing);
test('v6.2 task manifests permit only bounded synthetic source paths and branches',()=>{
 assert.equal(t.paths.length,2);
 for(const patch of [{branch:'main'},{branch:'experiment/v62-orchestrator'},{paths:['.github/workflows/ci.yml']},{paths:['lab/v62/src/../checkout.test.mjs']},{paths:[a,a]},{repository:'other/repo'},{cases:[raw.cases[0],raw.cases[0]]}])assert.throws(()=>task({...raw,...patch}));
});
test('v6.2 proposal is multi-file, not bound to predetermined replacement',()=>{
 const p=validateProposal(t,src,draft);assert.equal(p.changes.length,2);
 assert.equal(p.hash,validateProposal(t,src,{...draft,changes:[...draft.changes].reverse()}).hash);
 const changes=draft.changes.map(c=>({...c,content:'export const another=99;\n'}));
 assert.notEqual(p.hash,validateProposal(t,src,{...draft,changes}).hash);
 assert.notEqual(p.hash,validateProposal({...t,objective:'different approved objective'},src,draft).hash);
});
test('v6.2 rejects stale, out-of-scope, duplicate, unchanged and extra fields',()=>{
 const c=draft.changes[0];
 for(const changes of [[{...c,beforeSha:'a'.repeat(40)}],[{...c,path:'lab/v62/checkout.test.mjs'}],[c,c],[{...c,content:src[a].content}],[{...c,mode:'120000'}],[{...c,content:'x'.repeat(16385)}]])assert.throws(()=>validateProposal(t,src,{...draft,changes}));
 assert.throws(()=>validateProposal(t,src,{...draft,base:'b'.repeat(40)}));
});
test('v6.2 evidence uses declared criteria, validates both outcomes and totals',()=>{
 assert.equal(check(evidence(false)).fail,3);assert.equal(check(evidence(true)).pass,18);
 const f=evidence(false);
 for(const log of [f.log.replace('LAB-V62','missing'),f.log.replace('# fail 3','# fail 0'),f.log+'\n'+f.log])assert.throws(()=>check({...f,log}));
 for(const patch of [{head_branch:'main'},{run_attempt:2},{head_sha:'b'.repeat(40)}])assert.throws(()=>check({...f,run:{...f.run,...patch}}));
});
test('v6.2 state machine prevents bypass and records transitions',()=>{
 let s={task:t,phase:'WAITING_CI',audit:[]};
 assert.throws(()=>move(s,'APPLYING'));
 for(const to of ['FAILURE_DETECTED','ANALYSIS_REQUESTED','AWAITING_APPROVAL','APPLYING','PATCH_APPLIED','VERIFYING','COMPLETED'])s=move(s,to);
 assert.equal(s.audit.length,7);assert.throws(()=>move(s,'APPLYING'));
 const p=publicState({...s,sources:src,proposal:validateProposal(t,src,draft)});
 assert.equal(p.sources,undefined);assert.equal(p.proposal,undefined);assert.equal(p.phase,'COMPLETED');
});
