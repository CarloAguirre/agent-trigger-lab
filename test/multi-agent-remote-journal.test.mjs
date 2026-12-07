import test from 'node:test';
import assert from 'node:assert/strict';
import {initialMultiExecution,integrationBranch,reserveReady,fenceExecution} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
import {beginRemote,confirmRemote,pendingRemoteOperations,validateRemoteJournal,remoteKey} from '../apps/api/dist/modules/multi-agent/domain/remote-journal.js';
const id='12345678-1234-1234-1234-123456789abc',base='a'.repeat(40),s0=()=>initialMultiExecution(id,id,'b'.repeat(64),base,2);
const intent={kind:'INTEGRATION_REF',key:remoteKey('INTEGRATION_REF',id),branch:integrationBranch(id),baseSha:base};
test('Journal commits intent before result and never permits replay of ambiguous operation',()=>{
 const s=beginRemote(s0(),intent,1000);assert.equal(s.version,1);assert.equal(pendingRemoteOperations(s).length,1);validateRemoteJournal(s);
 assert.throws(()=>beginRemote(s,intent,1001),/already issued/);
 assert.throws(()=>confirmRemote(s,intent.key,{sha:'c'.repeat(40)},1001),/mismatch/);
 const fenced=fenceExecution(s,s.version,1002,true);assert.equal(pendingRemoteOperations(fenced).length,1);
 assert.throws(()=>confirmRemote(fenced,intent.key,{sha:base},1003),/fenced/);
 const confirmed=confirmRemote(s,intent.key,{sha:base},1001);validateRemoteJournal(confirmed);assert.equal(pendingRemoteOperations(confirmed).length,0);
 assert.throws(()=>confirmRemote(confirmed,intent.key,{sha:base},1002),/unavailable/);
 assert.throws(()=>validateRemoteJournal({...confirmed,remoteJournal:confirmed.remoteJournal.slice(1)}));
 assert.throws(()=>beginRemote(s0(),{...intent,branch:'main'},1000));
});
test('Activity journal is scoped to exact reserved lease and never stores arbitrary fields',()=>{
 const first=confirmRemote(beginRemote(s0(),intent,1000),intent.key,{sha:base},1001);
 const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
 const a={id:'api',mode:'AGENT',paths:['src/a.ts'],dependencies:[],blockers:[],objective:'A',acceptance:['CI'],validation:'CI',principles:['prove-it-works']};
 const r=reserveReady(first,first.version,{activities:[a],order:['api'],agents:[{id:'agent-a',state:'AVAILABLE',provider:'chatgpt',capabilities:caps}]},1002,5000),l=r.leases[0];
 const op={kind:'ACTIVITY_REF',key:remoteKey('ACTIVITY_REF',l.leaseId),leaseId:l.leaseId,activityId:l.activityId,branch:l.branch,baseSha:l.baseSha};
 assert.throws(()=>beginRemote(r.snapshot,{...op,token:'secret'},1003));
 assert.throws(()=>beginRemote(r.snapshot,{...op,branch:l.branch.replace('/1','/2')},1003));
 const pending=beginRemote(r.snapshot,op,1003);
 const confirmed=confirmRemote(pending,op.key,{sha:base},1004);validateRemoteJournal(confirmed);
 assert.equal(confirmed.remoteJournal.length,4);
});
