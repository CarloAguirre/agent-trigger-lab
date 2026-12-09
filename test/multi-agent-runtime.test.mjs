import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {createMultiRuntime,fencePersistedMultiRuns} from '../apps/api/dist/modules/multi-agent/services/multi-runtime.js';
import {createLocalCd} from '../apps/api/dist/modules/local-cd/local-cd.service.js';
const projectId=randomUUID(),repository='Example/sandbox',base='a'.repeat(40),proposalHash='b'.repeat(64),revision='c'.repeat(64),workflow={id:5,path:'.github/workflows/ci.yml',name:'CI'};
const tasks=['api','web'].map(id=>({id,mode:'AGENT',paths:['src/'+id+'.ts'],objective:id,dependencies:[],blockers:[],validation:'CI',acceptance:['CI'],principles:['prove-it-works']}));
const play={proposalHash,agentCount:2,experimentalHostConfirmed:true};
function fixture(){
 let s=null,now=1000,paired=false,stops=0,owned=true;
 const calls=[],remote=[],contexts=[];
 const current={version:3,planRevisionHash:revision,integrations:{github:{repository,branch:'main',baseSha:base,workflow,permissions:{push:true}},pstack:{repository:'Example/pstack',ref:'main'}},planner:{phase:'PLAN_REVIEWED',pstackRef:'main',context:{schema:2,projectId,repository:{name:repository,branch:'main',sha:base,workflow},methodology:{repository:'Example/pstack'}},plan:{proposalHash,activities:tasks,order:['api','web']}}};
 const store={initialize:async(v,rev,version)=>{assert.equal(rev,revision);assert.equal(version,3);if(s)return false;s=structuredClone(v);return true},read:async id=>id===projectId&&s?structuredClone(s):null,compareAndSwap:async(before,after)=>{if(!isDeepStrictEqual(before,s))return false;s=structuredClone(after);return true}};
 const client={issue:async(b,expiresAt)=>{assert.ok(s);assert.equal(expiresAt,3601000);const sessionId=randomUUID();remote.push({sessionId,agentId:b.agentId,provider:b.provider,phase:'ISSUED',panelReady:false,activityId:null});return {sessionId,bootstrap:'d'.repeat(64)}},status:async()=>structuredClone(remote),attach:async(id,c)=>{assert.equal(s.leases.find(l=>l.agentId===c.agentId).leaseId,c.lease.leaseId);contexts.push(c);remote.find(r=>r.sessionId===id).activityId=c.activity.id},complete:async()=>{},stop:async()=>{stops++;for(const r of remote)r.phase='REVOKED'}};
 const localCd=createLocalCd(()=>now,{allowCombined:true});
 const github={
  createIntegration:async(s,f)=>{await f();calls.push('integration');return {sha:s.integrationSha,branch:'experiment/integration-'+projectId}},
  createActivity:async(s,l,f)=>{await f();calls.push(l.activityId);return {sha:l.baseSha,branch:l.branch}},
  activityReady:async()=>null,openPullRequest:async()=>assert.fail('unexpected PR'),prepareCandidate:async()=>assert.fail('unexpected candidate'),observeCandidate:async()=>assert.fail('unexpected CI')
 };
 const runtime=createMultiRuntime({store,current:async()=>structuredClone(current),client,localCd,assertOwned:()=>{if(!owned)throw Error('ownership lost')},now:()=>now,interval:0,github:()=>github,native:()=>({}),readPolicy:()=>async()=> 'ALLOWED'});
 const pair=()=>{paired=true;return localCd.pair(repository)};
 function bind(i){remote[i].phase='BOUND';remote[i].panelReady=true}
 return {runtime,store,calls,remote,contexts,pair,bind,current,stops:()=>stops,snapshot:()=>s,setNow:n=>now=n,loseOwnership:()=>owned=false};
}
test('Runtime Play preflight, two distinct panel heartbeats, CAS claim, Stop and restart fence',async()=>{
 const f=fixture(),r=f.runtime;
 await assert.rejects(()=>r.play(projectId,play),/Conecta ACC Connector/);
 f.pair();
 const result=await r.play(projectId,play);assert.equal(result.launches.length,2);assert.notEqual(result.launches[0].sessionId,result.launches[1].sessionId);
 assert.equal((await r.status(projectId)).state,'WAITING_AGENTS');assert.equal((await r.status(randomUUID())).state,'RUNTIME_BUSY');
 assert.equal((await r.status(projectId)).snapshot.version,0);assert.equal(f.calls.length,0);
 assert.ok(!JSON.stringify(await r.status(projectId)).includes('d'.repeat(64)));
 await assert.rejects(()=>r.play(projectId,play),/unavailable/);
 await r.step();assert.equal(f.calls.length,0);
 f.bind(0);await r.step();assert.equal(f.calls.length,0);
 f.remote[1].phase='BOUND';await r.step();assert.equal(f.calls.length,0);
 f.bind(1);await r.step();assert.deepEqual(f.calls,['integration','api','web']);assert.equal(f.contexts.length,2);
 assert.equal((await r.status(projectId)).state,'RUNNING');
 assert.deepEqual(await Promise.all(f.contexts.map(c=>r.claim(c))),[true,true]);
 assert.equal(f.snapshot().records.filter(x=>x.phase==='DEVELOPING').length,2);
 const stopped=await r.stop(projectId);assert.equal(stopped.state,'STOPPED');assert.equal(stopped.snapshot.leases.length,2);assert.equal(f.stops(),1);
 assert.equal(await r.claim(f.contexts[0]),false);await r.step();assert.equal(f.calls.length,3);
 await fencePersistedMultiRuns(f.store,[projectId],()=>{},()=>2000);
 assert.equal(f.snapshot().phase,'STOPPED');await r.close();assert.equal(f.stops(),1);
});
test('Revoked panel fences both reservations before further remote operations',async()=>{
 const f=fixture(),r=f.runtime;f.pair();await r.play(projectId,play);f.bind(0);f.bind(1);await r.step();
 f.remote[1].phase='REVOKED';await r.step();
 const status=await r.status(projectId);assert.equal(status.state,'RECONCILE_REQUIRED');assert.equal(status.snapshot.phase,'STOPPED');assert.equal(status.snapshot.leases.length,2);assert.equal(f.calls.length,3);
 await r.close();
});
test('Reviewed Pstack mismatch refuses Play without remote mutations',async()=>{
 const f=fixture();f.pair();f.current.integrations.pstack.ref='other';
 await assert.rejects(()=>f.runtime.play(projectId,play),/Pstack configuration/);assert.equal(f.calls.length,0);assert.equal(f.snapshot(),null);
 await f.runtime.close();
});

test('Only a verified completed run can reset MCP and launch a different project; old claims stay fenced',async()=>{
 const another=randomUUID(),snapshots=new Map(),sessions=[],coordinators=[],resets=[];
 const current=id=>({version:3,planRevisionHash:revision,integrations:{github:{repository,branch:'main',baseSha:base,workflow,permissions:{push:true}},pstack:{repository:'Example/pstack',ref:'main'}},planner:{phase:'PLAN_REVIEWED',pstackRef:'main',context:{schema:2,projectId:id,repository:{name:repository,branch:'main',sha:base,workflow},methodology:{repository:'Example/pstack'}},plan:{proposalHash,activities:tasks,order:['api','web']}}});
 const store={initialize:async s=>{if(snapshots.has(s.projectId))return false;snapshots.set(s.projectId,s);return true},read:async id=>snapshots.get(id)??null,compareAndSwap:async()=>false};
 const client={issue:async b=>{const sessionId=randomUUID();sessions.push({sessionId,agentId:b.agentId,provider:b.provider,phase:'BOUND',panelReady:true,activityId:null});return {sessionId,bootstrap:'d'.repeat(64)}},status:async()=>structuredClone(sessions),stop:async()=>{for(const s of sessions)s.phase='REVOKED'},reset:async id=>{assert.ok(sessions.every(s=>s.phase==='REVOKED'));resets.push(id);sessions.length=0}};
 const localCd=createLocalCd(()=>1000,{allowCombined:true});localCd.pair(repository);
 // Test the supervisor's lifecycle boundary; actual integration evidence is
 // tested by the native coordinator and PostgreSQL suites independently.
 const runtime=createMultiRuntime({store,current:async id=>current(id),client,localCd,assertOwned:()=>{},now:()=>1000,interval:0,github:()=>({}),native:()=>({}),readPolicy:()=>async()=> 'ALLOWED',makeCoordinator:o=>{
  let snapshot=o.initial,revoked=false;
  const c={start:async()=>{},tick:async()=>{},dispatchReady:async()=>{},claim:async()=>assert.fail('Stale claim reached coordinator'),status:()=>({snapshot,sessionRevocationConfirmed:revoked}),stop:async()=>{await o.sessions.stop();revoked=true;snapshot={...snapshot,phase:'STOPPED'}},complete:async()=>{await o.sessions.stop();revoked=true;snapshot={...snapshot,phase:'COMPLETED'};snapshots.set(snapshot.projectId,snapshot)}};
  coordinators.push(c);return c;
 }});
 const first=await runtime.play(projectId,play);await runtime.step();
 await assert.rejects(()=>runtime.play(another,play),/unavailable/);assert.equal(resets.length,0);
 await coordinators[0].complete();
 assert.equal((await runtime.status(another)).state,'NOT_STARTED');assert.equal(await runtime.canPlan(another),true);
 const next=await runtime.play(another,play);assert.deepEqual(resets,[first.executionId]);assert.notEqual(next.executionId,first.executionId);
 await runtime.step();
 assert.equal(await runtime.claim({projectId,executionId:first.executionId,proposalHash}),false);
 assert.equal(await runtime.claim({projectId:another,executionId:first.executionId,proposalHash}),false);
 assert.equal((await runtime.status(projectId)).state,'COMPLETED');
 await runtime.stop(another);await assert.rejects(()=>runtime.play(randomUUID(),play),/unavailable/);
 await runtime.close();
});

test('Unverified legacy panels time out before any GitHub mutation or reservation',async()=>{
 const f=fixture(),r=f.runtime;f.pair();await r.play(projectId,play);
 for(const s of f.remote)s.phase='BOUND';await r.step();assert.deepEqual(f.calls,[]);
 f.setNow(301001);await r.step();const status=await r.status(projectId);
 assert.equal(status.state,'RECONCILE_REQUIRED');assert.equal(status.failure.stage,'PANEL_PREFLIGHT');assert.equal(status.failure.reason,'Panel preflight deadline expired');assert.equal(status.snapshot.leases.length,0);assert.deepEqual(f.calls,[]);await r.close();
});
test('An undeliverable approved activity fails preflight before durable initialization',async()=>{
 const f=fixture();f.pair();f.current.planner.plan.activities=f.current.planner.plan.activities.map(a=>({...a,objective:'x'.repeat(2001)}));
 await assert.rejects(()=>f.runtime.play(projectId,play),/cannot be delivered/);assert.equal(f.snapshot(),null);assert.deepEqual(f.calls,[]);await f.runtime.close();
});
