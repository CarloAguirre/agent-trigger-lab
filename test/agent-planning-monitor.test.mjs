import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeAgentEvent} from '../apps/web/src/modules/projects/components/agent-team-events.ts';
import {encodeClaudeUsage} from '@agent/contracts';
const row=(message,activityId=null)=>({id:1,seq:1,at:1000,message,activityId,launchId:'fixture'});
test('planning logs are projected onto slot 1 before the runner has an activity',()=>{
 assert.equal(decodeAgentEvent(row('[ACC] Planificando EDT con Pstack')).kind,'RUNNING');
 assert.equal(decodeAgentEvent(row('[Pstack] Consultando documento')).body,'[Pstack] Consultando documento');
 assert.equal(decodeAgentEvent(row('[Claude] Leer archivo')).slot,1);
 assert.equal(decodeAgentEvent(row('[ACC] Plan validado')).kind,'DONE');
 assert.equal(decodeAgentEvent(row('[ACC] Detenido en planning · error')).kind,'FAILED');
 const usage=encodeClaudeUsage({phase:'plan',outcome:'ok',input:20,output:10,cacheRead:0,cacheWrite:0,costUsd:0.01});
 assert.equal(decodeAgentEvent(row(usage)).kind,'USAGE');
 assert.equal(decodeAgentEvent(row('[ACC] Agente 02 | RUNNING | QA','a')).slot,2);
 assert.equal(decodeAgentEvent(row('[ACC] unassigned','a')),null);
});
