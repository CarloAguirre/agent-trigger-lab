import test from 'node:test';
import assert from 'node:assert/strict';
import {REPO,BRANCH,BASE,FIX,OLD,cases,evidence,proposal,patch,transition,publicState} from '../src/repair-v61.mjs';
function fixture(passing=false){
 const id='12345',sha=passing?'a'.repeat(40):BASE,conclusion=passing?'success':'failure';
 const run={id:Number(id),head_sha:sha,head_branch:BRANCH,repository:{full_name:REPO},path:'.github/workflows/ci.yml',event:'push',run_attempt:1,status:'completed',conclusion};
 const artifact={source:'github-actions',runId:id,sha,outcome:conclusion};
 const log=cases.map(([name,subtotal,percent,expected,failed])=>'timestamp # LAB-V6 '+JSON.stringify({name,subtotal,percent,expected,actual:passing?expected:failed})).concat(['# tests 18','# pass '+(passing?18:14),'# fail '+(passing?0:4)]).join('\n');
 return {id,sha,run,artifact,log,passing};
}
const validate=f=>evidence(f.run,f.artifact,f.log,f.id,f.sha,f.passing);
test('v6.1 correlates failing and passing QA evidence',()=>{assert.equal(validate(fixture()).fail,4);assert.equal(validate(fixture(true)).pass,18);});
test('v6.1 rejects unrelated run, rerun, stale commit, altered artifact',()=>{
 for(const change of [{head_branch:'main'},{run_attempt:2},{head_sha:'b'.repeat(40)},{event:'pull_request'},{path:'.github/workflows/probe-v5.yml'}]){
  const f=fixture();Object.assign(f.run,change);assert.throws(()=>validate(f));
 }
 const f=fixture();f.artifact.sha='a'.repeat(40);assert.throws(()=>validate(f));
});
test('v6.1 rejects missing markers, changed expectations and inconsistent totals',()=>{
 const f=fixture();for(const log of [f.log.replace('LAB-V6','REMOVED'),f.log.replace('"expected":8000','"expected":2000'),f.log.replace('# pass 14','# pass 18'),f.log+'\n'+f.log])assert.throws(()=>validate({...f,log}));
});
test('v6.1 binds the reviewed expression to base and refuses arbitrary patches',()=>{
 const p=proposal(BASE,FIX);assert.match(p.hash,/^[a-f0-9]{64}$/);assert.deepEqual(p,proposal(BASE,FIX));
 assert.throws(()=>proposal('b'.repeat(40),FIX));assert.throws(()=>proposal(BASE,'0'));
 assert.equal(patch('return '+OLD+';',FIX),'return '+FIX+';');assert.throws(()=>patch('return 0;',FIX));assert.throws(()=>patch(OLD+OLD,FIX));
});
test('v6.1 cannot skip approval or reapply a completed patch',()=>{
 let s={phase:'WAITING_CI'};
 for(const to of ['FAILURE_DETECTED','ANALYSIS_REQUESTED','AWAITING_APPROVAL','APPLYING','PATCH_APPLIED','VERIFYING','COMPLETED'])s=transition(s,s.phase,to);
 assert.throws(()=>transition(s,'COMPLETED','APPLYING'));assert.throws(()=>transition({phase:'ANALYSIS_REQUESTED'},'ANALYSIS_REQUESTED','APPLYING'));
});
test('v6.1 public state projects fixed lab data only',()=>{
 const out=publicState({phase:'FAILURE_DETECTED',failure:{...validate(fixture()),secret:'private'},secret:'private',proposal:{expression:'private',hash:'private'}});
 assert.equal(out.failure.fail,4);assert.equal(out.proposalHash,null);assert.ok(!JSON.stringify(out).includes('private'));
});
