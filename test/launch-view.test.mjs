import test from 'node:test';
import assert from 'node:assert/strict';
import {planningLaunch,executionLaunch,nextActivation,availableLaunchCode} from '../apps/web/src/launch-view.mjs';
const ticket='a'.repeat(64),runner={phase:'WAITING_COMMIT',schema:2};
test('planning waits until confirmed claim; copying does not change state',()=>{
 const c={job:{phase:'WAITING_CHAT'},ticket};
 assert.equal(planningLaunch({launching:true}),'preparing');
 assert.equal(planningLaunch(c),'waiting');assert.equal(planningLaunch({...c,copied:true}),'waiting');
 for(const phase of ['CLAIMED','RECEIVED','REGISTERED','CANCELLED','EXPIRED','REJECTED'])assert.equal(planningLaunch({...c,job:{phase}}),null);
 assert.equal(planningLaunch({job:{phase:'WAITING_CHAT'}}),'waiting');
});
test('execution modal awaits backend activation, not copy; missing codes, failures and reconciliation',()=>{
 const x={state:runner,session:'NONE',ticket,awaitingActivation:true};
 assert.equal(executionLaunch({launching:true}),'preparing');
 assert.equal(executionLaunch(x),'waiting');assert.equal(executionLaunch({...x,copied:true}),'waiting');
 assert.equal(availableLaunchCode(x),ticket);
 assert.equal(executionLaunch({...x,session:'ACTIVE'}),null);assert.equal(availableLaunchCode({...x,session:'ACTIVE'}),'');
 assert.equal(executionLaunch({...x,session:'UNAVAILABLE',ticket:''}),'waiting');
 assert.equal(availableLaunchCode({...x,session:'UNAVAILABLE'}),'');
 assert.equal(availableLaunchCode({...x,sessionInfo:{authorizationPending:false}}),'');
 assert.equal(executionLaunch({...x,state:{...runner,reconcileOnly:true}}),null);
 assert.equal(executionLaunch({...x,state:{phase:'STOPPED'}}),null);
 assert.equal(executionLaunch({...x,awaitingActivation:false,ticket:'',sessionInfo:{authorizationPending:true}}),'waiting');
 assert.equal(nextActivation(false,{action:'start',runner,session:'NONE',ticket}),true);
 assert.equal(nextActivation(true,{action:'status',runner,session:'UNAVAILABLE'}),true);
 assert.equal(nextActivation(true,{action:'status',runner,session:'ACTIVE'}),false);
 assert.equal(nextActivation(true,{action:'stop',runner:{phase:'STOPPED'}}),false);
});
