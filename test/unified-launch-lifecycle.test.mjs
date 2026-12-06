import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,methodology} from '@agent/contracts/planning';
import {createUnifiedLaunchLifecycle} from '../apps/api/dist/modules/orchestration/services/unified-launch-lifecycle.js';
function fixture(){
 const snapshot={schema:2,projectId:'12345678-1234-1234-1234-123456789abc',projectName:'Synthetic',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['src/a.ts']},methodology,activities:[{id:'a',scope:'DEVELOPMENT'}],assumptions:[],stages:[]};
 const context={...snapshot,contextHash:hash(snapshot)},scope={files:[],directories:['src'],maxAgentActivities:1};
 const proposal={contextHash:context.contextHash,activities:[{id:'a',mode:'AGENT',objective:'Work',dependencies:[],acceptance:['Observed behavior'],validation:'Build and CI',blockers:[],principles:['prove-it-works'],paths:['src/a.ts']}]};
 let clock=1000;const records=new Map(),snapshots=new Map(),prepared={phase:'CONTEXT_READY',context,pstackRef:methodology.commit,createdAt:new Date(clock).toISOString()};
 const store={
  async insert(s,prepared){if([...records.values()].some(r=>!['STOPPED','EXPIRED'].includes(r.phase)))throw Error('Active grant');records.set(s.grant.id,structuredClone(s));snapshots.set(s.contextRevisionHash,structuredClone(prepared))},
  async readPlanning(id,revision){return structuredClone(snapshots.get(revision)??null)},
  async read(id){return structuredClone(records.get(id)??null)},
  async compareAndSet(id,version,next,plan){if(records.get(id)?.version!==version)return false;records.set(id,structuredClone(next));if(plan)snapshots.set(next.planRevisionHash,structuredClone(plan));return true}
 };
 return {context,prepared,scope,proposal,records,snapshots,service:createUnifiedLaunchLifecycle(store,()=>clock),setTime:n=>clock=n};
}
test('Bootstrap is consumed once under a CAS race and credentials are not persisted in plaintext',async()=>{
 const f=fixture(),first=await f.service.issue(f.prepared,f.scope,0),id=first.status.launchId;
 assert.equal(first.status.phase,'WAITING_LINK');
 await assert.rejects(()=>f.service.issue(f.prepared,f.scope,0),/Active grant/);
 await assert.rejects(()=>f.service.link(id,'b'.repeat(64)));
 const results=await Promise.allSettled([f.service.link(id,first.bootstrap),f.service.link(id,first.bootstrap)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const {session,status}=results.find(r=>r.status==='fulfilled').value;
 assert.equal(status.phase,'LINKED');
 const persisted=JSON.stringify(f.records.get(id));
 assert.ok(!persisted.includes(first.bootstrap)&&!persisted.includes(session));
 assert.equal(f.records.get(id).bootstrapDigest,null);
 await assert.rejects(()=>f.service.link(id,first.bootstrap));
 assert.deepEqual(await f.service.panelStatus(id,session),status);
 assert.ok(!JSON.stringify(await f.service.get(id)).includes('Digest'));
});
test('Validated plan remains distinct from dispatch; pause, resume and stop preserve authority boundaries',async()=>{
 const f=fixture(),start=await f.service.issue(f.prepared,f.scope,0),id=start.status.launchId,{session}=await f.service.link(id,start.bootstrap);
 await assert.rejects(()=>f.service.markRunning(id,hash(f.proposal)));
 await assert.rejects(()=>f.service.registerPlan(id,'b'.repeat(64),f.proposal));
 const bad=structuredClone(f.proposal);bad.activities[0].paths=['other/a.ts'];
 await assert.rejects(()=>f.service.registerPlan(id,session,bad));
 assert.equal((await f.service.get(id)).phase,'LINKED');
 assert.deepEqual(await f.service.planningContext(id,session),{context:f.context,scope:f.scope});
 const registered=await f.service.registerPlan(id,session,f.proposal);
 const record=f.records.get(id),staged=f.snapshots.get(record.planRevisionHash);
 assert.equal(staged.phase,'AWAITING_REVIEW');assert.equal(staged.plan.proposalHash,registered.plan.proposalHash);
 assert.equal(hash(staged),record.planRevisionHash);
 assert.equal(registered.status.phase,'PLAN_VALIDATED');
 await assert.rejects(()=>f.service.registerPlan(id,session,f.proposal));
 await assert.rejects(()=>f.service.markRunning(id,'c'.repeat(64)));
 assert.equal((await f.service.markRunning(id,registered.plan.proposalHash)).phase,'RUNNING');
 assert.equal((await f.service.pause(id,session)).phase,'PAUSED');
 await assert.rejects(()=>f.service.markRunning(id,registered.plan.proposalHash));
 assert.equal((await f.service.resume(id,session)).phase,'PLAN_VALIDATED');
 assert.equal((await f.service.stop(id)).phase,'STOPPED');
 assert.equal(f.records.get(id).sessionDigest,null);
 await assert.rejects(()=>f.service.resume(id,session));
 await assert.rejects(()=>f.service.markRunning(id,registered.plan.proposalHash));
 assert.equal((await f.service.stop(id)).phase,'STOPPED');
});
test('Expired bootstrap and launch credentials fail closed without silent renewal',async()=>{
 const f=fixture(),start=await f.service.issue(f.prepared,f.scope,0),id=start.status.launchId;
 f.setTime(601000);await assert.rejects(()=>f.service.link(id,start.bootstrap));
 assert.equal((await f.service.expire(id)).phase,'EXPIRED');
 assert.equal(f.records.get(id).bootstrapDigest,null);
 const next=await f.service.issue(f.prepared,f.scope,0),linked=await f.service.link(next.status.launchId,next.bootstrap);
 f.setTime(next.status.expiresAt);
 await assert.rejects(()=>f.service.panelStatus(next.status.launchId,linked.session));
 assert.equal((await f.service.expire(next.status.launchId)).phase,'EXPIRED');
 assert.equal(f.records.get(next.status.launchId).sessionDigest,null);
});

test('A missing or tampered immutable context cannot be replaced by a proposal caller',async()=>{
 const f=fixture(),issued=await f.service.issue(f.prepared,f.scope,0),id=issued.status.launchId,{session}=await f.service.link(id,issued.bootstrap);
 const revision=f.records.get(id).contextRevisionHash;
 f.snapshots.get(revision).context.projectName='changed';
 await assert.rejects(()=>f.service.planningContext(id,session));
 await assert.rejects(()=>f.service.registerPlan(id,session,f.proposal));
 assert.equal((await f.service.get(id)).phase,'LINKED');
});
