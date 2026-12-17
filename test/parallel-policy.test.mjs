import test from 'node:test';
import assert from 'node:assert/strict';
import {selectParallelWave,parallelPathsConflict,parallelBarrier,validParallelActivities,validExecutionProfile,executionProfileOf} from '@agent/contracts';
const a=(id,paths,dependencies=[],mode='AGENT',blockers=[])=>({id,paths,dependencies,mode,blockers});
const project={activities:['a','b','c','d','e'].map(id=>({id,wbs:id,title:id,description:id,scope:'DEVELOPMENT'}))};
const wave=(activities,history=[],cap=3)=>selectParallelWave(project,{activities},history,cap).map(a=>a.id);
test('parallel ready prefix respects dependency, cap, human barrier and order',()=>{
 const tasks=[a('a',['apps/api/src/a.ts']),a('b',['apps/web/src/b.ts']),a('c',['apps/web/src/c.ts']),a('d',['apps/web/src/d.ts'],['a']),a('e',['apps/web/src/e.ts'])];
 assert.deepEqual(wave(tasks),['a','b','c']);assert.deepEqual(wave(tasks,[],2),['a','b']);
 assert.deepEqual(wave(tasks,[],5),['a','b','c']);
 assert.deepEqual(wave([tasks[0],a('b',[],[],'EXTERNAL'),tasks[2]]),['a']);
 assert.deepEqual(wave([tasks[0],a('b',['apps/web/src/b.ts'],[], 'AGENT',['approval']),tasks[2]]),['a']);
 assert.deepEqual(wave([a('a',['apps/api/src/a.ts'],['b']),tasks[1],tasks[2]]),['b']);
 assert.deepEqual(wave(tasks,[{activityId:'a',conclusion:'success'}]),['b','c','d']);
});
test('shared paths, path prefixes, case and infrastructure are serialized',()=>{
 assert.equal(parallelPathsConflict(['src/A.ts'],['src/a.ts']),true);
 assert.equal(parallelPathsConflict(['src/a'],['src/a/file.ts']),true);
 for(const p of ['package.json','apps/api/package.json','apps/api/src/migrations/0001.sql','packages/contracts/src/a.ts','apps/web/vite.config.ts','scripts/test.mjs'])assert.equal(parallelBarrier([p]),true,p);
 assert.deepEqual(wave([a('a',['src/a.ts']),a('b',['src/A.ts'])]),['a']);
 assert.deepEqual(wave([a('a',['src/a.ts']),a('b',['apps/api/package.json']),a('c',['src/c.ts'])]),['a']);
 const t=id=>({...a(id,['src/'+id+'.ts']),wbs:id,title:id,description:id});
 assert.equal(validParallelActivities(t('a'),[t('b')],2),true);
 assert.equal(validParallelActivities(t('a'),[{...t('b'),dependencies:['a']}],2),false);
 assert.equal(validParallelActivities(t('a'),[t('a')],2),false);
});
test('parallel profile is explicit, Claude only and requires multiple slots',()=>{
 const p={agent:'CLAUDE',localCd:false,integrationPr:false,maxAgents:3,parallel:true};
 assert.equal(validExecutionProfile(p),true);assert.equal(validExecutionProfile({...p,agent:'DESKTOP'}),false);assert.equal(validExecutionProfile({...p,maxAgents:1}),false);
 assert.deepEqual(executionProfileOf({claudeLocalRequired:true,maxAgents:3,parallelRequired:true}),p);
});
