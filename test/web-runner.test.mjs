import test from 'node:test';
import assert from 'node:assert/strict';
import {activityExecution,readObservation} from '../apps/web/src/runner-view.ts';
import {buildHandoff} from '@agent/contracts/context-observation';
import {buildHandoff as historical} from '../packages/contracts/src/context-observation.mjs';
test('Execution projection distinguishes CI, human acceptance and unconfirmed history',()=>{
 const activity={id:'a'},planning={status:'Pendiente',plan:null,sequence:null};
 assert.equal(activityExecution(activity,planning,{phase:'STOPPED',history:[{activityId:'a',conclusion:'success'}]}).status,'CI aprobado');
 assert.equal(activityExecution(activity,planning,{phase:'STOPPED',history:[{activityId:'a',conclusion:'human_accepted'}]}).status,'Aceptada por usuario');
 assert.equal(activityExecution(activity,planning,{phase:'STOPPED',history:[{activityId:'a',conclusion:'failure'}]}).status,'Pendiente');
 assert.equal(activityExecution(activity,planning,{phase:'WAITING_CI',activityId:'a'}).status,'Verificando GitHub Actions');
 assert.equal(activityExecution(activity,planning,null),planning);
});
test('Observable context is finite and handoff retains the shared historical implementation',()=>{
 assert.equal(readObservation({estimatedTokens:NaN}),null);
 const o={estimatedTokens:25,claimed:1,requests:2,bytes:100,warningThreshold:100,warning:false};
 assert.deepEqual(readObservation(o),o);
 assert.equal(readObservation({...o,bytes:-1}),null);
 assert.equal(buildHandoff,historical);
 assert.equal(buildHandoff({schema:2,phase:'WAITING_COMMIT'}),null);
});
