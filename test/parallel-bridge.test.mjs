import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivityBridge} from '../apps/mcp/dist/modules/execution/activity-bridge.mjs';
const projectId='12345678-1234-1234-1234-123456789abc';
const task=id=>({id,mode:'AGENT',paths:['src/'+id+'.ts'],wbs:id,title:id,description:id,dependencies:[],blockers:[],acceptance:['test'],objective:'Work',validation:'test',principles:['prove-it-works']});
const context=()=>({schema:2,projectId,repository:'Example/sandbox',proposalHash:'a'.repeat(64),edtSha:'b'.repeat(64),branch:'experiment/project-'+projectId,base:'c'.repeat(40),activityId:'a',activity:task('a'),paths:['src/a.ts'],maxActivities:3,expiresAt:Date.now()+60000,executionMode:'CLAUDE',parallelActivities:[task('b'),task('c')]});
test('parallel candidate grant preserves single-use primary publication ticket, rejects invalid sibling scope',()=>{
 const c=context();
 for(const patch of [{executionMode:undefined},{parallelActivities:[{...task('b'),paths:['src/a.ts']}]},{parallelActivities:[{...task('b'),dependencies:['a']}]},{parallelActivities:[{...task('b'),blockers:['approval']}]},{maxActivities:2},{parallelActivities:[{...task('b'),paths:['.env']}]},{parallelActivities:[{...task('b'),paths:['apps/api/src/migrations/0001.sql']}]}])assert.throws(()=>createActivityBridge().admin({action:'start',context:{...c,...patch}}),/Invalid parallel activity scope/);
 const b=createActivityBridge(),ticket=b.admin({action:'start',context:c}).ticket;
 const token=b.sessionCall({action:'arm',code:ticket},2).token,poll=b.sessionCall({action:'poll',code:token},2);
 assert.equal(poll.activityId,'a');assert.deepEqual(b.claim(poll.ticket,2).parallelActivities,c.parallelActivities);
 assert.equal(b.sessionCall({action:'poll',code:token},2).phase,'WAITING');assert.throws(()=>b.claim(poll.ticket,2));
 const next={...c,activityId:'b',activity:task('b'),paths:['src/b.ts'],parallelActivities:undefined};
 delete next.parallelActivities;
 b.admin({action:'start',context:next});const ready=b.sessionCall({action:'poll',code:token},2);assert.equal(ready.activityId,'b');assert.equal(b.claim(ready.ticket,2).activityId,'b');
});
