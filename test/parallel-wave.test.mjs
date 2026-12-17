import test from 'node:test';
import assert from 'node:assert/strict';
import {runCandidateWave,parallelSlotSink} from '../apps/mcp/dist/modules/claude/parallel-wave.mjs';
import {summarizeActivityTime,activityTimeStart,activityTimeEndPrefix,activityTimeStageStart,activityTimeStageEndPrefix} from '@agent/contracts';
test('parallel dispatch really overlaps writers and never returns before all settle',async()=>{
 let active=0,peak=0,finished=0;const calls=[];
 const run=async(item,slot)=>{calls.push([item,slot]);active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,item===1?10:30));active--;finished++;if(item===1)throw Error('fixture')};
 await assert.rejects(runCandidateWave([1,2,3],3,run),/no publication/);
 assert.equal(peak,3);assert.equal(finished,3);assert.deepEqual(calls,[[1,1],[2,2],[3,3]]);
 await assert.rejects(runCandidateWave([1,2,3],2,run),/capacity/);
});
test('parallel slot attribution is scoped by activity and raw accounting appears once',()=>{
 const events=[],sink=parallelSlotSink((m,a)=>events.push([m,a]),'b',2,'B.001');
 sink('[ACC] Agente 01 | RUNNING | Implementación');sink('[ACC] Agente 01 | USAGE | [ACC] Claude usage');sink('[ACC] raw');
 assert.deepEqual(events,[['[ACC] Agente 02 | RUNNING | B.001 · Implementación','b'],['[ACC] Agente 02 | USAGE | [ACC] Claude usage','b'],['[ACC] raw','b']]);
});
test('candidate and integration durations add without counting wait between them',()=>{
 const e=(at,message)=>({activityId:'a',launchId:'x',at,message});
 const [r]=summarizeActivityTime([e(1000,'[ACC] Actividad A · desarrollo autorizado'),e(1100,activityTimeStageStart),e(2100,activityTimeStageEndPrefix+'1000'),e(100000,activityTimeStart),e(102000,activityTimeEndPrefix+'2000')]);
 assert.equal(r.elapsedMs,3000);assert.equal(r.incompleteAttempts,0);
 const [partial]=summarizeActivityTime([e(1000,activityTimeStageStart),e(2000,activityTimeStageEndPrefix+'1000')]);assert.equal(partial.elapsedMs,1000);assert.equal(partial.incompleteAttempts,0);
});
