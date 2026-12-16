import test from 'node:test';
import assert from 'node:assert/strict';
import {selectReviewRoles,phasePstackPaths,conciseHandoff,pragmaticImplementation,invocationTimeout} from '../apps/mcp/dist/modules/claude/efficiency.mjs';
import {bundledPstack} from '../apps/mcp/dist/modules/methodology/pstack-snapshot.mjs';
import {runReviewTeam} from '../apps/mcp/dist/modules/claude/team.mjs';
import {validExecutionProfile,executionProfileOf,encodeClaudeUsage,parseClaudeUsage} from '@agent/contracts';
test('adaptive capacity reserves a writer and skips redundant specialists on routine work',async()=>{
 assert.deepEqual(selectReviewRoles({objective:'Ajustar color'},['apps/web/src/Button.tsx'],5),[]);
 assert.deepEqual(selectReviewRoles({objective:'Autorización de roles'},['apps/api/src/auth.ts'],5,'ECONOMY'),['Seguridad y límites']);
 const paths=['apps/api/src/app.ts','apps/web/src/App.tsx','packages/contracts/src/index.ts'];
 assert.deepEqual(selectReviewRoles({objective:'Integración'},paths,2),['Diseño técnico']);
 assert.ok(selectReviewRoles({objective:'Integración'},paths,5).length<=4);
 assert.ok(selectReviewRoles({objective:'UI'},['apps/web/src/App.tsx'],3,'DEEP').length>0);
 const logs=[];let calls=0;
 assert.equal(await runReviewTeam(5,async()=>{calls++;return 'ok'},m=>logs.push(m),[]),'');
 assert.equal(calls,0);
 await runReviewTeam(3,async()=>{calls++;return 'ok'},m=>logs.push(m),['QA y pruebas']);
 assert.equal(calls,1);assert.ok(logs.some(x=>x.includes('Agente 02 | RUNNING')));assert.ok(!logs.some(x=>x.includes('Agente 01 | RUNNING')));
 await assert.rejects(runReviewTeam(1,async()=>{throw Error('never')},()=>{},['QA y pruebas']),/Invalid specialist assignment/);
});
test('context selection retains every principle and TDD, full catalog available, no lowered checks',()=>{
 const all=Object.keys(bundledPstack);
 const plan=phasePstackPaths(all,'BALANCED','plan'),review=phasePstackPaths(all,'ECONOMY','review'),writer=phasePstackPaths(all,'BALANCED','implementation'),repair=phasePstackPaths(all,'BALANCED','repair');
 assert.deepEqual(plan,review);assert.equal(plan.filter(p=>p.includes('/principle-')).length,5);assert.ok(plan.includes('skills/tdd/SKILL.md'));
 assert.deepEqual(writer.slice(0,plan.length),plan);assert.deepEqual(repair.slice(0,plan.length),plan);
 assert.ok(writer.includes('skills/poteto-mode/playbooks/feature.md'));assert.ok(repair.includes('skills/poteto-mode/playbooks/bug-fix.md'));
 assert.ok(plan.length<phasePstackPaths(all,'DEEP','plan').length);
 assert.match(conciseHandoff,/No reduzcas el análisis/);assert.match(pragmaticImplementation,/No sacrifiques/);
});
test('invocation time remains bounded by launch authorization',()=>{
 assert.equal(invocationTimeout('plan',999999),480000);assert.equal(invocationTimeout('tdd',999999),720000);assert.equal(invocationTimeout('implementation',2000),2000);assert.equal(invocationTimeout('review',999999),240000);
});
test('efficiency is optional, immutable profile projection and compatible usage phases',()=>{
 const p={agent:'CLAUDE',localCd:false,integrationPr:true,maxAgents:4,efficiency:'ECONOMY'};
 assert.equal(validExecutionProfile(p),true);assert.deepEqual(executionProfileOf({claudeLocalRequired:true,integrationPrRequired:true,maxAgents:4,efficiency:'ECONOMY'}),p);
 assert.equal(validExecutionProfile({...p,efficiency:'BALANCED'}),false);assert.equal(validExecutionProfile({...p,agent:'DESKTOP'}),false);
 for(const phase of ['review','repair']){const s={phase,outcome:'ok',input:1,output:2,cacheRead:3,cacheWrite:4,costUsd:0.01};assert.deepEqual(parseClaudeUsage(encodeClaudeUsage(s)),s)}
});
