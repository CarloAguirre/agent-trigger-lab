import test from 'node:test';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {createMultiCoordinator} from '../apps/api/dist/modules/multi-agent/services/coordinator.js';
import {initialMultiExecution,integrationBranch} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
import {candidateBranch} from '../apps/api/dist/modules/multi-agent/domain/candidate-branch.js';
import {createLocalCd} from '../apps/api/dist/modules/local-cd/local-cd.service.js';
import {createCandidateCdQueue} from '../apps/api/dist/modules/multi-agent/services/candidate-cd-queue.js';
import {localCdSteps} from '@agent/contracts';
const id='12345678-1234-1234-1234-123456789abc',repo='Example/sandbox',base='a'.repeat(40);
const sha=v=>createHash('sha1').update(v).digest('hex');
const task=(id,dependencies=[],mode='AGENT')=>({id,paths:mode==='AGENT'?['src/'+id+'.ts']:[],dependencies,mode,blockers:[],objective:id,acceptance:['CI'],validation:'CI',principles:['prove-it-works']});
const activities=[task('api'),task('web'),task('tests',['api','web']),task('qa',['tests'],'EXTERNAL')];
const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
function fixture({canPromote=true,useNative=false,stopFails=false,timing={},beforeCreateActivity=async()=>{}}={}){
 let current=initialMultiExecution(id,id,'b'.repeat(64),base,2),integration=base,now=1000,stopped=false,policy='ALLOWED',ci=true,mergedCi=true,wrongTree=false;
 const attached=new Map(),heads=new Map(),ready=new Set(),promotions=[],prepared=[],activityReads=[];
 const slots=['a','b'].map(id=>({id,provider:id==='a'?'chatgpt':'claude',state:'AVAILABLE',capabilities:caps}));
 const store={read:async()=>structuredClone(current),compareAndSwap:async(old,next)=>{if(!isDeepStrictEqual(old,current))return false;current=structuredClone(next);return true}};
 const sessions={slots:()=>slots,attach:async(a,c)=>{assert.ok(!attached.has(a));attached.set(a,c)},complete:async(a,l)=>{assert.equal(attached.get(a).lease.leaseId,l);attached.delete(a)},stop:async()=>{stopped=true;if(stopFails)throw Error('MCP offline')}};
 const github={
  createIntegration:async(s,f)=>{await f();assert.equal(s.integrationSha,integration);return {sha:integration,branch:integrationBranch(id)}},
  createActivity:async(s,l,f)=>{await f();await beforeCreateActivity(l);assert.equal(l.baseSha,integration);heads.set(l.activityId,sha(l.activityId));return {branch:l.branch,sha:l.baseSha}},
  activityReady:async(s,l)=>{activityReads.push(l.activityId);return ready.has(l.activityId)?heads.get(l.activityId):null},
  openPullRequest:async(s,l,a,f)=>{await f();return {number:activities.findIndex(x=>x.id===a.id)+1,headSha:heads.get(l.activityId),baseSha:integration}},
  prepareCandidate:async(s,l,a,n,f)=>{await f();const head=heads.get(l.activityId),p={branch:candidateBranch(id,l,integration,head),sha:sha(integration+head),prNumber:n,integrationBase:integration,activityHead:head};prepared.push(p);return p},
  observeCandidate:async(s,l,a,p,readPolicy)=>{
   if(!ci)return {phase:'WAITING_CI'};
   const files=a.paths.map(filename=>({filename,status:'modified'})),pr={number:p.prNumber,repository:repo,state:'open',draft:false,headBranch:l.branch,headSha:p.activityHead,baseBranch:integrationBranch(id),baseSha:integration,policy:'UNKNOWN'};
   pr.policy=await readPolicy(pr);
   return {phase:'CI_VERIFIED',observation:{repository:repo,workflowId:5,integrationHead:integration,activityBranchHead:p.activityHead,pr,activityCommit:{sha:p.activityHead,parents:[l.baseSha],files,filesComplete:true},candidate:{sha:p.sha,parents:[p.integrationBase,p.activityHead],files,filesComplete:true},ci:{id:String(prepared.indexOf(p)+1),repository:repo,workflowId:5,headSha:p.sha,status:'completed',conclusion:'success'}}};
  }
 };
 const local=createLocalCd(()=>now,{allowCombined:true}),{key}=local.pair(repo),cd=createCandidateCdQueue(local,()=>now);
 const native={
  prepareTree:async(s,l,t,p)=>sha('tree:'+p.sha),
  merge:async(s,l,t,o,f)=>{await f();assert.equal(s.integrationSha,integration);integration=sha('native:'+o.candidateSha);promotions.push(integration);return integration},
  observe:async(s,l,t,o,actual)=>mergedCi?{phase:'CI_VERIFIED',observation:{sha:actual,treeSha:wrongTree?sha('wrong'):o.candidateTreeSha,parents:[o.baseSha,o.headSha],files:t.paths.map(filename=>({filename,status:'modified'})),filesComplete:true,prNumber:o.prNumber,prMerged:true,integrationHead:integration,repository:repo,ci:{id:String(Number(o.ciRunId)+100),workflowId:5,headSha:actual,status:'completed',conclusion:'success'}}}:{phase:'WAITING_CI'}
 };
 const coordinator=createMultiCoordinator({initial:current,activities,order:activities.map(a=>a.id),policy:{repository:repo,workflowId:5},store,github,sessions,cd,readPolicy:async()=>policy,now:()=>now,...timing,...(useNative?{native}:canPromote?{promote:async(o,f)=>{await f();assert.equal(o.integrationHead,integration);integration=o.candidate.sha;promotions.push(integration);return integration}}:{})});
 function report(status='PASS'){const {job}=local.poll(key);assert.ok(job);local.report(key,{jobId:job.jobId,commit:job.commit,status,steps:status==='PASS'?localCdSteps.map(name=>({name,exitCode:0,durationMs:1})):[{name:'fetch',exitCode:1,durationMs:1}]});return job}
 async function claimBoth(){await coordinator.start();const r=await coordinator.dispatchReady();assert.deepEqual(r.map(a=>a.activityId),['api','web']);assert.deepEqual(await Promise.all([...attached.values()].map(c=>coordinator.claim(c))),[true,true]);ready.add('api');ready.add('web')}
 return {coordinator,attached,prepared,promotions,activityReads,report,claimBoth,ready,setPolicy:v=>policy=v,setCi:v=>ci=v,setMergedCi:v=>mergedCi=v,setWrongTree:v=>wrongTree=v,stopped:()=>stopped,current:()=>current,setNow:v=>{now=v;local.poll(key)}};
}
test('Two agent claims in parallel, serial combined CI/CD, exact promotion and DAG unlock',async()=>{
 const f=fixture();await f.claimBoth();const c=f.coordinator;
 f.setCi(false);assert.equal((await c.tick()).waiting,'WAITING_CI');assert.equal(f.prepared.length,1);assert.equal((await c.dispatchReady()).length,0);
 f.setCi(true);assert.equal((await c.tick()).waiting,'WAITING_CD');const first=f.report();
 await c.tick();assert.equal(f.promotions.length,1);assert.equal(f.promotions[0],first.commit);assert.equal((await c.dispatchReady()).length,0);
 assert.equal((await c.tick()).waiting,'WAITING_CD');assert.equal(f.prepared.length,2);assert.equal(f.prepared[1].integrationBase,first.commit);
 const second=f.report();await c.tick();assert.equal(f.promotions[1],second.commit);
 const r=await c.dispatchReady();assert.deepEqual(r.map(a=>a.activityId),['tests']);assert.equal(f.current().integrations.length,2);assert.equal(f.current().remoteJournal.filter(e=>e.state==='CONFIRMED'&&e.key.startsWith('PROMOTION:')).length,2);assert.equal(f.current().integrationSha,second.commit);
 assert.equal(await c.claim([...f.attached.values()][0]),true);f.ready.add('tests');await c.tick();f.report();await c.tick();
 assert.equal(c.status().blocked.find(a=>a.activityId==='qa').reason,'HUMAN');assert.equal(c.status().completed,false);assert.equal((await c.dispatchReady()).length,0);
 const done=await c.acceptHuman('qa','QA reviewed by supervisor');
 assert.equal(done.snapshot.phase,'COMPLETED');assert.equal(done.completed,true);assert.equal(done.snapshot.humanEvidence[0].activityId,'qa');
 assert.ok(f.stopped());await assert.rejects(()=>c.acceptHuman('qa','Again'));
});
test('Unverified PR policy and absent exact promotion cannot advance integration',async()=>{
 const f=fixture({canPromote:false});await f.claimBoth();const c=f.coordinator;
 f.setPolicy('UNKNOWN');await c.tick();f.report();
 assert.equal((await c.tick()).waiting,'WAITING_REVIEW');assert.equal(f.current().integrations.length,0);
 f.setPolicy('ALLOWED');assert.equal((await c.tick()).waiting,'WAITING_PROMOTION');
 assert.equal(f.current().integrationSha,base);assert.equal((await c.dispatchReady()).length,0);
 await c.stop();assert.ok(f.stopped());assert.equal(f.current().phase,'STOPPED');assert.equal(f.current().leases.length,2);
});
test('Failed local evidence fences both outstanding leases without new dispatch',async()=>{
 const f=fixture();await f.claimBoth();await f.coordinator.tick();f.report('FAIL');
 await assert.rejects(()=>f.coordinator.tick(),/CD failed/);assert.ok(f.stopped());assert.equal(f.current().phase,'STOPPED');
 assert.ok(f.current().records.every(r=>r.phase==='RECONCILING'));assert.equal(f.promotions.length,0);
});

test('Native PR merge quarantines a different SHA until fresh CI and CD pass; second PR uses verified result',async()=>{
 const f=fixture({useNative:true});await f.claimBoth();const c=f.coordinator;
 await c.tick();const pre=f.report();
 f.setMergedCi(false);assert.equal((await c.tick()).waiting,'WAITING_MERGED_CI');
 const actual=f.promotions[0];assert.notEqual(actual,pre.commit);assert.equal(f.current().integrationSha,base);
 assert.equal(f.current().integrations.length,0);assert.equal((await c.dispatchReady()).length,0);
 assert.equal((await c.tick()).waiting,'WAITING_MERGED_CI');assert.equal(f.prepared.length,1);
 f.setMergedCi(true);assert.equal((await c.tick()).waiting,'WAITING_MERGED_CD');
 const post=f.report();assert.equal(post.commit,actual);assert.equal(post.branch,integrationBranch(id));assert.notEqual(post.jobId,pre.jobId);
 await c.tick();assert.equal(f.current().integrationSha,actual);assert.equal(f.current().integrations[0].nativeMerge.preCandidateSha,pre.commit);
 await c.tick();assert.equal(f.prepared[1].integrationBase,actual);
 f.report();await c.tick();await c.tick();f.report();await c.tick();
 assert.equal(f.current().integrations.length,2);assert.deepEqual((await c.dispatchReady()).map(a=>a.activityId),['tests']);
});
test('Failed post-merge validation preserves old verified pointer and blocks both agents',async()=>{
 const f=fixture({useNative:true});await f.claimBoth();const c=f.coordinator;
 await c.tick();f.report();await c.tick();await c.tick();f.report('FAIL');
 await assert.rejects(()=>c.tick(),/Merged CD failed/);assert.equal(f.current().integrationSha,base);
 assert.equal(f.current().integrations.length,0);assert.equal(f.current().phase,'STOPPED');assert.equal(f.current().leases.length,2);
});
test('Wrong merged tree is rejected despite fresh CI and CD',async()=>{
 const f=fixture({useNative:true});await f.claimBoth();const c=f.coordinator;
 await c.tick();f.report();await c.tick();f.setWrongTree(true);await c.tick();f.report();
 await assert.rejects(()=>c.tick(),/tree, parents or scope mismatch/);assert.equal(f.current().integrationSha,base);assert.equal(f.current().phase,'STOPPED');
});

test('Remote stop failure still durably fences the coordinator and is reported',async()=>{
 const f=fixture({stopFails:true});await f.claimBoth();
 await assert.rejects(()=>f.coordinator.stop(),/revocation not confirmed/);
 assert.equal(f.current().phase,'STOPPED');assert.equal(f.current().leases.length,2);
 assert.equal(f.coordinator.status().sessionRevocationConfirmed,false);
});

test('Supervisor CI/CD window survives original model grant expiry without changing its lease',async()=>{
 const f=fixture({useNative:true,timing:{ttl:100,verificationTtl:10000,ciTtl:500,cdTtl:500}});await f.claimBoth();
 const original=f.current().leases[0].expiresAt,c=f.coordinator;
 f.setCi(false);await c.tick();
 assert.equal(f.current().audit.find(e=>e.action==='PR_OPEN').verificationDeadline,11000);
 f.setNow(1200);f.setCi(true);await c.tick();
 assert.equal(f.current().leases[0].expiresAt,original);
 const pre=f.report();assert.equal(pre.expiresAt,1700);
 f.setNow(1300);await c.tick();await c.tick();const post=f.report();assert.equal(post.expiresAt,1800);
 await c.tick();assert.equal(f.current().integrations.length,1);
});
test('CI phase timeout fences even though the overall supervisor window remains live',async()=>{
 const f=fixture({timing:{ttl:100,verificationTtl:10000,ciTtl:50,cdTtl:50}});await f.claimBoth();
 f.setCi(false);await f.coordinator.tick();f.setNow(1050);
 await assert.rejects(()=>f.coordinator.tick(),/Verification budget expired: PRE_CI/);
 assert.equal(f.current().phase,'STOPPED');assert.equal(f.promotions.length,0);
});

test('Slow second branch cannot expose the first task early or queue remote verification ahead of outstanding claims',async()=>{
 let enter,release;const entered=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
 const f=fixture({beforeCreateActivity:async l=>{if(l.activityId==='web'){enter();await gate}}}),c=f.coordinator;
 await c.start();const dispatch=c.dispatchReady();await entered;
 assert.equal(f.attached.size,0);assert.equal(f.current().leases.length,2);f.setNow(16000);
 release();await dispatch;assert.equal(f.attached.size,2);
 const [a,b]=[...f.attached.values()];
 assert.equal(await c.claim(a),true);f.ready.add('api');
 await c.tick();assert.deepEqual(f.activityReads,[]);assert.deepEqual(await c.dispatchReady(),[]);
 assert.equal(await c.claim(b),true);await c.tick();assert.deepEqual(f.activityReads,['api','web']);
});
test('First sanitized failure survives subsequent Stop and never includes raw transport secrets',async()=>{
 const f=fixture({beforeCreateActivity:async()=>{throw Error('raw transport payload should never be reported')}}),c=f.coordinator;
 await c.start();await assert.rejects(()=>c.dispatchReady());const first=c.status().failure;
 assert.equal(first.stage,'CREATE_ACTIVITY_REF');assert.equal(first.reason,'UNCLASSIFIED_FAILURE');assert.ok(!JSON.stringify(c.status()).includes('raw transport payload'));
 await c.stop();assert.deepEqual(c.status().failure,first);assert.equal(f.current().phase,'STOPPED');
});
