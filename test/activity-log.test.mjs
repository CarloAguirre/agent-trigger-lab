import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivityLogCollector,parseActivityLogBatch,createActivityLogRepository} from '../apps/api/dist/modules/orchestration/repositories/activity-log.repository.js';
test('Collector persists once, resumes cursor after storage failure and scopes launches',async()=>{
 const rows=[],calls=[];let fail=true;
 const event={seq:1,at:Date.now(),activityId:'a',message:'[TDD] Resultado: test-first-red'};
 const c=createActivityLogCollector(async(id,after)=>{calls.push([id,after]);return after?{events:[],cursor:after}:{events:[event],cursor:1}},async(id,project,events)=>{if(fail){fail=false;throw Error('storage')};rows.push(...events.map(e=>({id,project,...e})))},()=>{});
 await c.start('launch-a','project-a');await c.drain();await c.drain();await c.drain();assert.equal(rows.length,1);assert.deepEqual(calls.slice(0,3),[['launch-a',0],['launch-a',0],['launch-a',1]]);
 await c.start('launch-b','project-b');await c.drain();assert.equal(rows[1].project,'project-b');
 assert.throws(()=>parseActivityLogBatch({events:[{...event,message:'unfiltered output'}],cursor:1},0));
});

test('planning log reads null activity only, keeps project scope and independent cursor',async()=>{
 const project='12345678-1234-1234-1234-123456789abc',calls=[];
 const db={options:{type:'postgres'},query:async(sql,params)=>{calls.push({sql,params});return [{id:42,launchId:project,activityId:params[1],seq:1,at:new Date(1000),message:'[ACC] Planificando EDT con Pstack'}]}};
 const log=createActivityLogRepository(db);
 const result=await log.read(project,null,0);
 assert.match(calls[0].sql,/project_id=\$1 AND activity_id IS NOT DISTINCT FROM \$2 AND id>\$3/);
 assert.deepEqual(calls[0].params,[project,null,0]);assert.equal(result.events[0].activityId,null);assert.equal(result.cursor,42);
 await log.read(project,'activity-1',42);assert.deepEqual(calls[1].params,[project,'activity-1',42]);
 await assert.rejects(()=>log.read('bad',null,0));await assert.rejects(()=>log.read(project,'',0));
});
