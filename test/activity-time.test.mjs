import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeActivityTime,activityTimeStart,activityTimeEndPrefix} from '@agent/contracts';
import {activityHours} from '../apps/web/src/modules/projects/domain/activity-hours.ts';
const row=(launchId,at,message,activityId='a')=>({launchId,at,message,activityId});
const start='[ACC] Actividad A.001 · desarrollo autorizado',push='[Git] Push completado · aaaaaaa',stop='[ACC] Detenido en local implementation and validation · failure';
test('observed attempt intervals never include time between launches, and new durations supersede legacy intervals',()=>{
 const r=summarizeActivityTime([row('old',1000,start),row('old',11000,stop),row('new',100000,start),row('new',100100,activityTimeStart),row('new',130000,push),row('new',130100,activityTimeEndPrefix+'30000'),row('new',130200,'[ACC] Commit aaaaaaa publicado; esperando verificación'),row('x',200000,start,'b'),row('y',300000,push,'b')]);
 assert.deepEqual(r[0],{activityId:'a',elapsedMs:40000,incompleteAttempts:0});
 assert.equal(r[1].elapsedMs,null);assert.equal(r[1].incompleteAttempts,2);
});
test('only a matching active launch can add live time, completed or paused open intervals remain unknown',()=>{
 const [t]=summarizeActivityTime([row('old',1000,start),row('old',361000,stop),row('new',900000,activityTimeStart)]);
 assert.deepEqual(activityHours(4,t,false,'new',false,1620000),{actual:.3,partial:false,live:true,tone:'info'});
 assert.deepEqual(activityHours(4,t,true,'new',false,1620000),{actual:.1,partial:true,live:false,tone:'warn'});
 assert.equal(activityHours(4,undefined,false,undefined).actual,null);
 assert.equal(activityHours(4,{activityId:'a',elapsedMs:1080000,incompleteAttempts:0},true,undefined).tone,'good');
 assert.equal(activityHours(4,{activityId:'a',elapsedMs:18000000,incompleteAttempts:0},true,undefined).tone,'bad');
 assert.equal(activityHours(4,{activityId:'a',elapsedMs:1080000,incompleteAttempts:0},true,undefined,true).partial,true);
});
test('new end without start remains measurable, invalid or duplicate markers do not fabricate duration',()=>{
 const result=summarizeActivityTime([row('x',2000,activityTimeEndPrefix+'1000'),row('y',3000,activityTimeStart,'b'),row('y',4000,activityTimeEndPrefix+'1000','b'),row('y',5000,activityTimeEndPrefix+'1000','b')]);
 assert.equal(result[0].elapsedMs,1000);assert.equal(result[1].elapsedMs,null);
});
