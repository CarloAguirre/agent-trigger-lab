import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivityBridge} from '../apps/mcp/src/activity-bridge.mjs';
import {PILOT_SHA,PILOT_EDT} from '../apps/mcp/src/planning-bridge.mjs';
import {stages} from '../apps/mcp/src/taskflow-scope.mjs';
const id='12345678-1234-1234-1234-123456789abc';
test('v6.10 scoped session sends each activity at most once and Stop revokes pending ticket',()=>{
 let time=1000;const b=createActivityBridge({now:()=>time});
 const context=wbs=>({projectId:id,edtSha:PILOT_EDT,repository:'CarloAguirre/agent_test_app',branch:'experiment/taskflow-'+id,base:PILOT_SHA,wbs,path:'packages/contracts/src/index.ts',paths:[...stages[wbs].required,...stages[wbs].optional],expiresAt:time+600000});
 const start=wbs=>b.admin({action:'start',context:context(wbs)});
 const a=start('T01.001');assert.throws(()=>b.sessionCall({action:'arm',code:'a'.repeat(64)}));
 const {token}=b.sessionCall({action:'arm',code:a.ticket});
 const call=action=>b.sessionCall({action,code:token});
 assert.equal(call('poll').ticket,a.ticket);assert.equal(call('poll').phase,'WAITING');b.claim(a.ticket);
 const c=start('T02.001');assert.equal(call('poll').ticket,c.ticket);assert.equal(call('poll').phase,'WAITING');
 assert.equal(call('stop').phase,'STOPPED');assert.throws(()=>b.claim(c.ticket));assert.equal(call('poll').phase,'STOPPED');
 assert.equal(b.admin({action:'session-status',projectId:id}).phase,'STOPPED');
});
test('v6.10 heartbeat timeout terminates session and invalidates pending request',()=>{
 let time=1000;const b=createActivityBridge({now:()=>time});
 const {ticket}=b.admin({action:'start',context:{projectId:id,edtSha:PILOT_EDT,repository:'CarloAguirre/agent_test_app',branch:'experiment/taskflow-'+id,base:PILOT_SHA,wbs:'T01.001',path:'packages/contracts/src/index.ts',expiresAt:time+600000}});
 const {token}=b.sessionCall({action:'arm',code:ticket});time+=180001;
 assert.equal(b.admin({action:'session-status',projectId:id}).phase,'EXPIRED');assert.equal(b.sessionCall({action:'poll',code:token}).phase,'STOPPED');assert.throws(()=>b.claim(ticket));
});
