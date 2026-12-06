import test from 'node:test';
import assert from 'node:assert/strict';
import {assertLocalCdPolicy} from '../apps/api/dist/modules/orchestration/domain/general-state.js';
import {createLocalCd} from '../apps/api/dist/modules/local-cd/local-cd.service.js';
import {validLocalCdReport,localCdSteps} from '@agent/contracts';
const id='12345678-1234-1234-1234-123456789abc',repo='Example/sandbox';
const candidate={projectId:id,executionId:id,proposalHash:'a'.repeat(64),activityId:'alpha',repository:repo,branch:'experiment/project-'+id,commit:'b'.repeat(40),runId:'12',expiresAt:120000};
const pass=j=>({jobId:j.jobId,commit:j.commit,status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:10}))});
test('Local CD gates exact commit once; rejects wrong keys, scope and reports; cancellation revokes',()=>{
 const s=createLocalCd(()=>1000);
 assert.equal(s.check(candidate).phase,'UNAVAILABLE');assert.throws(()=>s.assertReady(repo));
 const {key}=s.pair(repo);s.assertReady(repo);
 assert.equal(s.check(candidate).phase,'PENDING');assert.throws(()=>s.pair(repo));
 assert.throws(()=>s.poll('f'.repeat(64)));const {job}=s.poll(key);assert.equal(job.commit,candidate.commit);
 assert.equal(s.poll(key).job,null);
 assert.throws(()=>s.report(key,{...pass(job),commit:'c'.repeat(40)}));
 assert.throws(()=>s.report(key,{...pass(job),steps:pass(job).steps.slice(0,1)}));
 assert.equal(s.check({...candidate,commit:'c'.repeat(40)}).phase,'UNAVAILABLE');
 s.report(key,pass(job));assert.equal(s.check(candidate).phase,'PASS');assert.throws(()=>s.report(key,pass(job)));
 s.cancel(id);assert.equal(s.poll(key).activeJobId,null);assert.throws(()=>s.report(key,pass(job)));
 s.close();assert.throws(()=>s.poll(key));
});
test('Local CD expiry and failure cannot become a pass',()=>{
 let now=1000;const s=createLocalCd(()=>now);const {key}=s.pair(repo);s.check(candidate);const {job}=s.poll(key);
 const failed={jobId:job.jobId,commit:job.commit,status:'FAIL',steps:[{name:'fetch',exitCode:1,durationMs:5}]};
 assert.equal(validLocalCdReport(failed),true);assert.equal(validLocalCdReport({...failed,steps:[{name:'fetch',exitCode:0,durationMs:5}]}),false);
 s.report(key,failed);assert.equal(s.check(candidate).phase,'FAIL');now=40000;assert.equal(s.check(candidate).phase,'UNAVAILABLE');
});

test('Previously opted-in CD execution cannot resume without the local gate',()=>{
 assert.throws(()=>assertLocalCdPolicy({localCdRequired:true},false),/requiere CD local/);
 assert.doesNotThrow(()=>assertLocalCdPolicy({localCdRequired:true},true));
 assert.doesNotThrow(()=>assertLocalCdPolicy(null,false));
 assert.doesNotThrow(()=>assertLocalCdPolicy({},false));
});
