import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createMultiSessionRegistry} from '../apps/mcp/dist/modules/workspace/multi-session-registry.mjs';
const projectId=randomUUID(),executionId=randomUUID(),proposalHash='a'.repeat(64),repository='Example/sandbox';
const binding=(agentId,provider='chatgpt')=>({projectId,executionId,proposalHash,repository,agentId,provider});
function context(b,id){
 const lease={leaseId:randomUUID(),agentId:b.agentId,activityId:id,attempt:1,baseSha:'b'.repeat(40),branch:'experiment/activity-'+projectId+'/'+createHash('sha256').update(id).digest('hex')+'/1',expiresAt:20000};
 return {...b,lease,activity:{id,mode:'AGENT',paths:['src/'+id+'.ts'],objective:id,dependencies:[],blockers:[],validation:'CI',acceptance:['CI'],principles:['prove-it-works']}};
}
function fixture(){
 let now=1000;const registry=createMultiSessionRegistry({now:()=>now,heartbeatMs:5000});
 const a=binding('a'),b=binding('b','claude'),ia=registry.issue(a,60000),ib=registry.issue(b,60000);
 const sa=registry.bind(ia.sessionId,ia.bootstrap),sb=registry.bind(ib.sessionId,ib.bootstrap);
 const ca=context(a,'api'),cb=context(b,'web');registry.attach(sa.sessionId,ca);registry.attach(sb.sessionId,cb);
 return {registry,sa,sb,ca,cb,ia,ib,setNow:n=>{now=n}};
}
test('Two sessions have distinct model/view credentials and independently claim exactly one activity',async()=>{
 const {registry:r,sa:a,sb:b,ca,cb,ia}=fixture();
 assert.notEqual(a.modelKey,b.modelKey);assert.notEqual(a.modelKey,a.viewKey);
 assert.throws(()=>r.bind(ia.sessionId,ia.bootstrap));
 assert.throws(()=>r.heartbeat(a.sessionId,b.viewKey));assert.throws(()=>r.heartbeat(a.sessionId,a.modelKey));
 assert.throws(()=>r.issue(binding('c'),60000));assert.throws(()=>r.attach(a.sessionId,cb));
 await assert.rejects(()=>r.claim(a.sessionId,b.modelKey,async()=>true));await assert.rejects(()=>r.claim(a.sessionId,a.viewKey,async()=>true));
 let count=0;const results=await Promise.allSettled([r.claim(a.sessionId,a.modelKey,async()=>{count++;return true}),r.claim(a.sessionId,a.modelKey,async()=>{count++;return true}),r.claim(b.sessionId,b.modelKey,async()=>true)]);
 assert.equal(count,1);assert.equal(results.filter(x=>x.status==='fulfilled').length,2);
 assert.deepEqual(results[0].value,ca);assert.deepEqual(results[2].value,cb);
 r.complete(a.sessionId,ca.lease.leaseId);assert.throws(()=>r.attach(a.sessionId,ca));
 const next=context(binding('a'),'tests');r.attach(a.sessionId,next);assert.deepEqual(await r.claim(a.sessionId,a.modelKey,async()=>true),next);
 assert.ok(!JSON.stringify(r.status()).includes(a.modelKey));assert.ok(!JSON.stringify(r.status()).includes(b.viewKey));
});
test('Lost heartbeat or ambiguous durable claim fences all sessions, including in-flight work',async()=>{
 const {registry:r,sa:a,sb:b,setNow}=fixture();
 setNow(6001);assert.equal(r.expire().length,2);assert.ok(r.status().every(s=>s.phase==='REVOKED'));
 await assert.rejects(()=>r.claim(b.sessionId,b.modelKey,async()=>true));
 const f=fixture();let release;const pending=f.registry.claim(f.sa.sessionId,f.sa.modelKey,()=>new Promise(resolve=>{release=resolve}));
 await assert.rejects(()=>f.registry.claim(f.sb.sessionId,f.sb.modelKey,async()=>false),/reconciliation/);
 release(true);await assert.rejects(()=>pending,/reconciliation/);
 assert.ok(f.registry.status().every(s=>s.phase==='REVOKED'));
});

test('Panel heartbeat advertises each reserved lease only once, without exposing model credentials',()=>{
 const {registry:r,sa:a,ca}=fixture();
 assert.equal(r.status()[0].panelReady,false);
 const first=r.heartbeat(a.sessionId,a.viewKey);assert.equal(first.dispatchLeaseId,ca.lease.leaseId);
 assert.equal(r.status()[0].panelReady,true);assert.equal(r.heartbeat(a.sessionId,a.viewKey).dispatchLeaseId,null);
 assert.ok(!JSON.stringify(first).includes(a.modelKey));
});

test('Registry resets only a fully revoked identified run, and old capabilities remain invalid',async()=>{
 const f=fixture(),r=f.registry;
 assert.throws(()=>r.reset(executionId));
 let release;const claim=r.claim(f.sa.sessionId,f.sa.modelKey,()=>new Promise(resolve=>{release=resolve}));
 r.stop();assert.throws(()=>r.reset(executionId));release(true);await assert.rejects(()=>claim,/reconciliation/);
 assert.throws(()=>r.reset(randomUUID()));assert.deepEqual(r.reset(executionId),{reset:true});
 assert.deepEqual(r.status(),[]);
 const b={...binding('a'),projectId:randomUUID(),executionId:randomUUID()},issued=r.issue(b,60000);
 const next=r.bind(issued.sessionId,issued.bootstrap);
 assert.notEqual(next.modelKey,f.sa.modelKey);
 assert.throws(()=>r.heartbeat(f.sa.sessionId,f.sa.viewKey));
 assert.throws(()=>r.stopFromPanel(f.sa.sessionId,f.sa.viewKey));
 assert.equal(r.heartbeat(next.sessionId,next.viewKey).phase,'IDLE');
});

test('Trusted completion can release a claimed lease after model deadline without allowing another claim',async()=>{
 const f=fixture(),r=f.registry;
 await r.claim(f.sa.sessionId,f.sa.modelKey,async()=>true);
 // Keep both panels live while the supervisor validates independently.
 for(const now of [5000,9000,13000,17000,21000]){f.setNow(now);r.heartbeat(f.sa.sessionId,f.sa.viewKey);r.heartbeat(f.sb.sessionId,f.sb.viewKey)}
 await assert.rejects(()=>r.claim(f.sb.sessionId,f.sb.modelKey,async()=>true));
 r.complete(f.sa.sessionId,f.ca.lease.leaseId);
 assert.equal(r.heartbeat(f.sa.sessionId,f.sa.viewKey).phase,'IDLE');
});
