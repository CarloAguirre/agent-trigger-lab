import test from 'node:test';
import assert from 'node:assert/strict';
import {initialMultiExecution,acceptMultiHuman,finishMultiExecution} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
const id='12345678-1234-1234-1234-123456789abc',base='a'.repeat(40),s=initialMultiExecution(id,id,'b'.repeat(64),base,2);
const task=(id,deps=[],mode='EXTERNAL',blockers=[])=>({id,mode,paths:mode==='AGENT'?['src/a.ts']:[],dependencies:deps,blockers,objective:id,acceptance:['Human review'],validation:'Manual',principles:['prove-it-works']});
test('Human evidence cannot bypass dependencies, agent work or unresolved blockers',()=>{
 const input={activities:[task('approval'),task('qa',['approval']),task('blocked',[],'EXTERNAL',['Missing data']),task('code',[],'AGENT')],order:['approval','qa','blocked','code'],agents:[]};
 for(const id of ['qa','code','blocked'])assert.throws(()=>acceptMultiHuman(s,0,input,id,'Reviewed',1000),/not ready/);
 assert.throws(()=>acceptMultiHuman(s,0,input,'approval','',1000),/evidence/);
 const next=acceptMultiHuman(s,0,input,'approval','Reviewed',1000);
 assert.equal(next.humanEvidence.length,1);assert.equal(next.records[0].phase,'HUMAN_ACCEPTED');
 assert.throws(()=>acceptMultiHuman(next,next.version,input,'approval','Again',1001),/not ready/);
 assert.throws(()=>finishMultiExecution(next,next.version,input,1001),/not completed/);
});
