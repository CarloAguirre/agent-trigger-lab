import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleMultiAgent,scopesConflict} from '../apps/api/dist/modules/multi-agent/domain/scheduler.js';
const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
const agents=['a','b'].map(id=>({id,provider:'chatgpt',state:'AVAILABLE',capabilities:caps}));
const task=(id,paths,dependencies=[],mode='AGENT',blockers=[])=>({id,paths,dependencies,mode,blockers,objective:id,acceptance:['CI'],validation:'CI',principles:['prove-it-works']});
const plan=[task('contracts',['packages/contracts/src/index.ts']),task('api',['apps/api/src/app.ts'],['contracts']),task('web',['apps/web/src/App.tsx'],['contracts']),task('tests',['apps/api/test/tasks.test.mjs'],['api','web']),task('qa',[],['tests'],'EXTERNAL')];
const run=(records=[],activities=plan,slots=agents,maxConcurrent=2)=>scheduleMultiAgent({activities,order:activities.map(a=>a.id),records,agents:slots,maxConcurrent});
const integrated=activityId=>({activityId,phase:'INTEGRATED'});
test('DAG dispatches exactly two independent activities after integrated contracts; PR evidence alone does not unlock dependents',()=>{
 assert.deepEqual(run().assignments.map(a=>a.activityId),['contracts']);
 const active={activityId:'contracts',phase:'PR_OPEN',agentId:'a'};
 assert.deepEqual(run([active]).assignments,[]);
 const r=run([integrated('contracts')]);assert.deepEqual(r.assignments.map(a=>[a.activityId,a.agentId]),[['api','a'],['web','b']]);
 assert.equal(r.activeCount,2);assert.equal(r.waiting.find(x=>x.activityId==='tests').reason,'DEPENDENCIES');
 const partial=run([integrated('contracts'),integrated('api'),{activityId:'web',phase:'VERIFYING',agentId:'b'}]);assert.deepEqual(partial.assignments,[]);
 assert.deepEqual(run(['contracts','api','web'].map(integrated)).assignments.map(a=>a.activityId),['tests']);
 const qa=run(['contracts','api','web','tests'].map(integrated));assert.equal(qa.waiting[0].reason,'HUMAN');assert.equal(qa.completed,false);
 assert.equal(run([...['contracts','api','web','tests'].map(integrated),{activityId:'qa',phase:'HUMAN_ACCEPTED'}]).completed,true);
});
test('Exact paths, case and ancestor collisions hold reservations until integration',()=>{
 assert.ok(scopesConflict(['src/A.ts'],['src/a.ts']));assert.ok(scopesConflict(['src/x'],['src/x/file.ts']));assert.ok(!scopesConflict(['src/a.ts'],['src/ab.ts']));
 const p=[task('a',['src/a.ts']),task('b',['src/A.ts']),task('c',['src/c.ts'])];
 const r=run([],p);assert.deepEqual(r.assignments.map(a=>a.activityId),['a','c']);assert.equal(r.waiting[0].reason,'PATH_CONFLICT');
 const held=run([{activityId:'a',phase:'INTEGRATING',agentId:'a'}],p);assert.deepEqual(held.assignments.map(a=>a.activityId),['c']);
 assert.deepEqual(run([integrated('a')],p).assignments.map(a=>a.activityId),['b','c']);
});
test('Ambiguous work fences dispatch; unavailable provider and human/external cannot be silently assigned',()=>{
 const p=[task('a',['src/a.ts']),task('b',['src/b.ts']),task('human',[],[],'HUMAN'),task('blocked',['src/d.ts'],[],'AGENT',['Approval needed'])];
 const r=run([{activityId:'a',phase:'RECONCILING',agentId:'a'}],p);assert.equal(r.assignments.length,0);assert.ok(r.waiting.every(x=>x.reason==='RECONCILIATION'));
 const unsupported=[{...agents[0],provider:'claude',capabilities:{...caps,automaticContinuation:false}}];assert.equal(run([],p,unsupported).waiting[0].reason,'NO_AGENT');
 assert.equal(run([],p).waiting.find(x=>x.activityId==='human').reason,'HUMAN');assert.equal(run([],p).waiting.find(x=>x.activityId==='blocked').reason,'BLOCKER');
 assert.equal(run([],p,agents,1).assignments.length,1);
});
test('Invalid graph, identity, scope, state or capacity fails closed',()=>{
 assert.throws(()=>run([],[task('a',['src/a.ts'],['b']),task('b',['src/b.ts'],['a'])]),/topological/);
 assert.throws(()=>run([],[task('a',['src/a.ts']),task('a',['src/b.ts'])]),/identities/);
 assert.throws(()=>run([],[task('a',['.github/workflows/ci.yml'])]),/paths/);
 assert.throws(()=>run([integrated('api')]),/dependencies/);
 assert.throws(()=>run([{activityId:'qa',phase:'INTEGRATED'}]),/mode/);
 assert.throws(()=>run([{activityId:'contracts',phase:'DEVELOPING',agentId:'missing'}]),/reservation/);
 assert.throws(()=>run([integrated('contracts'),{activityId:'api',phase:'DEVELOPING',agentId:'a'},{activityId:'web',phase:'DEVELOPING',agentId:'a'}]),/Overlapping/);
});
