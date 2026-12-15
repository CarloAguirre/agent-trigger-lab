import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivityLogCollector,parseActivityLogBatch} from '../apps/api/dist/modules/orchestration/repositories/activity-log.repository.js';
test('Collector persists once, resumes cursor after storage failure and scopes launches',async()=>{
 const rows=[],calls=[];let fail=true;
 const event={seq:1,at:Date.now(),activityId:'a',message:'[TDD] Resultado: test-first-red'};
 const c=createActivityLogCollector(async(id,after)=>{calls.push([id,after]);return after?{events:[],cursor:after}:{events:[event],cursor:1}},async(id,project,events)=>{if(fail){fail=false;throw Error('storage')};rows.push(...events.map(e=>({id,project,...e})))},()=>{});
 await c.start('launch-a','project-a');await c.drain();await c.drain();await c.drain();assert.equal(rows.length,1);assert.deepEqual(calls.slice(0,3),[['launch-a',0],['launch-a',0],['launch-a',1]]);
 await c.start('launch-b','project-b');await c.drain();assert.equal(rows[1].project,'project-b');
 assert.throws(()=>parseActivityLogBatch({events:[{...event,message:'unfiltered output'}],cursor:1},0));
});
