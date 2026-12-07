import test from 'node:test';
import assert from 'node:assert/strict';
import {initialMultiExecution,integrationBranch} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
import {beginRemote,remoteKey} from '../apps/api/dist/modules/multi-agent/domain/remote-journal.js';
import {recoverInterruptedMultiExecution} from '../apps/api/dist/modules/multi-agent/services/recovery.js';
import {createGithubRecoveryReader} from '../apps/api/dist/modules/multi-agent/infrastructure/github-recovery.js';
const id='12345678-1234-1234-1234-123456789abc',base='a'.repeat(40),repo='Example/sandbox';
const initial=()=>initialMultiExecution(id,id,'b'.repeat(64),base,2);
const intent={kind:'INTEGRATION_REF',key:remoteKey('INTEGRATION_REF',id),branch:integrationBranch(id),baseSha:base};
test('Restart fences durable state before observing an uncertain ref and never replays a write',async()=>{
 let s=beginRemote(initial(),intent,1000),revoked=false;
 const store={read:async()=>structuredClone(s),compareAndSwap:async(old,next)=>{assert.equal(old.version,s.version);s=structuredClone(next);return true}};
 const calls=[],reader=createGithubRecoveryReader(repo,async args=>{
  assert.equal(s.phase,'STOPPED');assert.ok(revoked);calls.push(args);
  return {ref:'refs/heads/'+intent.branch,object:{type:'commit',sha:base}};
 });
 const r=await recoverInterruptedMultiExecution(store,id,reader,()=>revoked=true,()=>1001);
 assert.equal(r.snapshot.phase,'STOPPED');assert.equal(r.observations[0].finding,'MATCH');
 assert.equal(r.requiresSupervisor,true);assert.equal(r.snapshot.remoteJournal.length,1);
 assert.equal(calls.length,1);assert.ok(calls.every(a=>a.length===2&&a[0]==='api'));
 const again=await recoverInterruptedMultiExecution(store,id,async()=>{throw Error('network')},()=>{},()=>1002);
 assert.equal(again.snapshot.version,r.snapshot.version);assert.equal(again.observations[0].finding,'UNKNOWN');
});
test('Concurrent recovery CAS rejection prevents any remote inspection',async()=>{
 const s=beginRemote(initial(),intent,1000);
 await assert.rejects(()=>recoverInterruptedMultiExecution({read:async()=>s,compareAndSwap:async()=>false},id,async()=>{assert.fail('unexpected read')},()=>{},()=>1001),/changed during recovery/);
});
