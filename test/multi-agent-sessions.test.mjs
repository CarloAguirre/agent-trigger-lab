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
 for(const s of [sa,sb]){registry.probeDispatch(s.sessionId,s.dispatchKey);registry.heartbeat(s.sessionId,s.viewKey)}
 const ca=context(a,'api'),cb=context(b,'web');registry.attach(sa.sessionId,ca);registry.attach(sb.sessionId,cb);
 return {registry,sa,sb,ca,cb,ia,ib,setNow:n=>{now=n}};
}
test('Private panel dispatch is announced, scoped to one lease and committed once; view key cannot claim',async()=>{
 const {registry:r,sa:a,sb:b,ca,cb,ia}=fixture();
 assert.notEqual(a.dispatchKey,b.dispatchKey);assert.notEqual(a.dispatchKey,a.viewKey);assert.equal(a.modelKey,undefined);
 assert.throws(()=>r.bind(ia.sessionId,ia.bootstrap));
 assert.throws(()=>r.heartbeat(a.sessionId,b.viewKey));assert.throws(()=>r.heartbeat(a.sessionId,a.dispatchKey));
 assert.throws(()=>r.issue(binding('c'),60000));assert.throws(()=>r.attach(a.sessionId,cb));
 let count=0;const commit=async()=>{count++;return true};
 await assert.rejects(()=>r.claim(a.sessionId,a.dispatchKey,ca.lease.leaseId,commit));assert.equal(count,0);
 r.heartbeat(a.sessionId,a.viewKey);r.heartbeat(b.sessionId,b.viewKey);
 await assert.rejects(()=>r.claim(a.sessionId,b.dispatchKey,ca.lease.leaseId,commit));
 await assert.rejects(()=>r.claim(a.sessionId,a.viewKey,ca.lease.leaseId,commit));
 await assert.rejects(()=>r.claim(a.sessionId,a.dispatchKey,cb.lease.leaseId,commit));assert.equal(count,0);
 const results=await Promise.allSettled([r.claim(a.sessionId,a.dispatchKey,ca.lease.leaseId,commit),r.claim(a.sessionId,a.dispatchKey,ca.lease.leaseId,commit),r.claim(b.sessionId,b.dispatchKey,cb.lease.leaseId,commit)]);
 assert.equal(count,2);assert.equal(results.filter(x=>x.status==='fulfilled').length,2);
 assert.deepEqual(results[0].value,ca);assert.deepEqual(results[2].value,cb);
 r.complete(a.sessionId,ca.lease.leaseId);assert.throws(()=>r.attach(a.sessionId,ca));
 const next=context(binding('a'),'tests');r.attach(a.sessionId,next);r.heartbeat(a.sessionId,a.viewKey);
 await assert.rejects(()=>r.claim(a.sessionId,a.dispatchKey,ca.lease.leaseId,commit));
 assert.deepEqual(await r.claim(a.sessionId,a.dispatchKey,next.lease.leaseId,commit),next);
 assert.ok(!JSON.stringify(r.status()).includes(a.dispatchKey));assert.ok(!JSON.stringify(r.status()).includes(b.viewKey));
});
test('Lost heartbeat or ambiguous durable claim fences all sessions, including in-flight work',async()=>{
 const {registry:r,sa:a,sb:b,cb,setNow}=fixture();
 setNow(6001);assert.equal(r.expire().length,2);assert.ok(r.status().every(s=>s.phase==='REVOKED'));
 await assert.rejects(()=>r.claim(b.sessionId,b.dispatchKey,cb.lease.leaseId,async()=>true));
 const f=fixture();f.registry.heartbeat(f.sa.sessionId,f.sa.viewKey);f.registry.heartbeat(f.sb.sessionId,f.sb.viewKey);
 let release;const pending=f.registry.claim(f.sa.sessionId,f.sa.dispatchKey,f.ca.lease.leaseId,()=>new Promise(resolve=>{release=resolve}));
 await assert.rejects(()=>f.registry.claim(f.sb.sessionId,f.sb.dispatchKey,f.cb.lease.leaseId,async()=>false),/reconciliation/);
 release(true);await assert.rejects(()=>pending,/reconciliation/);
 assert.ok(f.registry.status().every(s=>s.phase==='REVOKED'));
});
test('Panel heartbeat advertises each reserved lease only once, without exposing credentials',()=>{
 const {registry:r,sa:a,ca}=fixture();
 assert.equal(r.status()[0].panelReady,true);
 const first=r.heartbeat(a.sessionId,a.viewKey);assert.equal(first.dispatchLeaseId,ca.lease.leaseId);
 assert.equal(r.status()[0].panelReady,true);assert.equal(r.heartbeat(a.sessionId,a.viewKey).dispatchLeaseId,null);
 assert.ok(!JSON.stringify(first).includes(a.dispatchKey));assert.ok(!JSON.stringify(first).includes(a.viewKey));
});
test('Registry resets only a fully revoked identified run, and old capabilities remain invalid',async()=>{
 const f=fixture(),r=f.registry;
 assert.throws(()=>r.reset(executionId));r.heartbeat(f.sa.sessionId,f.sa.viewKey);
 let release;const claim=r.claim(f.sa.sessionId,f.sa.dispatchKey,f.ca.lease.leaseId,()=>new Promise(resolve=>{release=resolve}));
 r.stop();assert.throws(()=>r.reset(executionId));release(true);await assert.rejects(()=>claim,/reconciliation/);
 assert.throws(()=>r.reset(randomUUID()));assert.deepEqual(r.reset(executionId),{reset:true});assert.deepEqual(r.status(),[]);
 const b={...binding('a'),projectId:randomUUID(),executionId:randomUUID()},issued=r.issue(b,60000);
 const next=r.bind(issued.sessionId,issued.bootstrap);
 assert.notEqual(next.dispatchKey,f.sa.dispatchKey);
 assert.throws(()=>r.heartbeat(f.sa.sessionId,f.sa.viewKey));assert.throws(()=>r.stopFromPanel(f.sa.sessionId,f.sa.viewKey));
 await assert.rejects(()=>r.claim(f.sa.sessionId,f.sa.dispatchKey,f.ca.lease.leaseId,async()=>true));
 assert.equal(r.heartbeat(next.sessionId,next.viewKey).phase,'IDLE');
});
test('Trusted completion can release a claimed lease after model deadline without allowing another claim',async()=>{
 const f=fixture(),r=f.registry;r.heartbeat(f.sa.sessionId,f.sa.viewKey);
 await r.claim(f.sa.sessionId,f.sa.dispatchKey,f.ca.lease.leaseId,async()=>true);
 for(const now of [5000,9000,13000,17000,21000]){f.setNow(now);r.heartbeat(f.sa.sessionId,f.sa.viewKey);r.heartbeat(f.sb.sessionId,f.sb.viewKey)}
 await assert.rejects(()=>r.claim(f.sb.sessionId,f.sb.dispatchKey,f.cb.lease.leaseId,async()=>true));
 r.complete(f.sa.sessionId,f.ca.lease.leaseId);assert.equal(r.heartbeat(f.sa.sessionId,f.sa.viewKey).phase,'IDLE');
});

test('A legacy heartbeat does not permit attachment: only the private dispatch preflight followed by a heartbeat does',()=>{
 const r=createMultiSessionRegistry({now:()=>1000}),b=binding('a'),i=r.issue(b,60000),s=r.bind(i.sessionId,i.bootstrap),c=context(b,'api');
 assert.equal(r.heartbeat(s.sessionId,s.viewKey).phase,'IDLE');assert.equal(r.status()[0].panelReady,false);
 assert.throws(()=>r.attach(s.sessionId,c),/ATTACH_PANEL_NOT_READY/);
 assert.throws(()=>r.probeDispatch(s.sessionId,s.viewKey),/SESSION_CREDENTIAL_INVALID/);
 assert.deepEqual(r.probeDispatch(s.sessionId,s.dispatchKey),{deliveryProtocol:1,sessionId:s.sessionId,phase:'PREFLIGHT_OK'});
 assert.equal(r.status()[0].panelReady,false);assert.throws(()=>r.attach(s.sessionId,c));
 assert.equal(r.heartbeat(s.sessionId,s.viewKey).phase,'IDLE');assert.equal(r.status()[0].panelReady,true);
 r.attach(s.sessionId,c);assert.throws(()=>r.probeDispatch(s.sessionId,s.dispatchKey),/PREFLIGHT_NOT_IDLE/);
 assert.equal(r.heartbeat(s.sessionId,s.viewKey).dispatchLeaseId,c.lease.leaseId);
});
