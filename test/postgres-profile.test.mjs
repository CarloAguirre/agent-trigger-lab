import test from 'node:test';
import assert from 'node:assert/strict';
import {validExecutionProfile,executionProfileOf,validPostgresEvidence,observeKnowledge} from '@agent/contracts';
import {hash,methodology} from '@agent/contracts/planning';
import {deriveUnifiedScope,withinUnifiedScope} from '../apps/api/dist/modules/orchestration/domain/unified-launch-policy.js';
test('PostgreSQL requires explicit Claude profile and is immutable in runner profile projection',()=>{
 const p={agent:'CLAUDE',localCd:false,integrationPr:false,postgres:true};
 assert.equal(validExecutionProfile(p),true);assert.equal(validExecutionProfile({...p,agent:'DESKTOP'}),false);assert.equal(validExecutionProfile({...p,postgres:false}),false);
 assert.deepEqual(executionProfileOf({claudeLocalRequired:true,postgresRequired:true}),p);
});
test('database profile adds only existing dependency manifests to normal source scope',()=>{
 const snapshot={schema:2,projectId:'12345678-1234-1234-1234-123456789abc',projectName:'Synthetic',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['apps/api/src/app.ts','apps/api/package.json','package.json','package-lock.json','docker-compose.yml','.env','.github/workflows/ci.yml']},methodology,activities:[{id:'a',scope:'DEVELOPMENT'}],assumptions:[],stages:[]};
 const c={...snapshot,contextHash:hash(snapshot)};
 const normal=deriveUnifiedScope(c),db=deriveUnifiedScope(c,true);
 assert.equal(withinUnifiedScope(normal,'apps/api/package.json'),false);
 for(const p of ['apps/api/package.json','package.json','package-lock.json','apps/api/src/migrations/0001_init.sql'])assert.equal(withinUnifiedScope(db,p),true,p);
 for(const p of ['docker-compose.yml','.env','.github/workflows/ci.yml','apps/web/package.json'])assert.equal(withinUnifiedScope(db,p),false,p);
});
test('only host-generated database observations are classified as operational knowledge',()=>{
 const e=observeKnowledge('[ACC] ACC-DB-001 · PostgreSQL local disponible · puerto 55432 · volumen persistente');assert.equal(e.ruleId,'ACC-DB-001');assert.equal(e.outcome,'verified');
 assert.equal(observeKnowledge('[Claude] ACC-DB-001 · PostgreSQL local disponible · puerto 55432 · volumen persistente'),null);
 assert.equal(observeKnowledge('[CI local] Migración PostgreSQL · FAIL').code,'MIGRATION_FAILED');
});
test('database evidence permits no secret fields or fabricated flags',()=>{
 const p={schema:1,engine:'postgresql',migrationCount:1,migrationHash:'a'.repeat(64),seeded:false,developmentReady:true,validation:'isolated-database'};
 assert.equal(validPostgresEvidence(p),true);
 assert.equal(validPostgresEvidence({...p,migrationCount:0}),true);
 for(const patch of [{databaseUrl:'secret'},{migrationCount:-1},{developmentReady:false},{validation:'shared'}])assert.equal(validPostgresEvidence({...p,...patch}),false);
});
