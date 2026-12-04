import test from 'node:test';
import assert from 'node:assert/strict';
import {nextTask,allowedChanges,stages,validateDependencyReview} from '../apps/mcp/src/taskflow-scope.mjs';
test('v6.9 advances only dependency-satisfied activities and stops for QA',()=>{
 const project={activities:[{id:'a',wbs:'T01.001',scope:'DEVELOPMENT'},{id:'b',wbs:'T02.001',scope:'DEVELOPMENT'},{id:'q',wbs:'T03.002',scope:'EXTERNAL'}]};
 const plan={activities:[{id:'a',mode:'AGENT',dependencies:[],blockers:[]},{id:'b',mode:'AGENT',dependencies:['a'],blockers:[]},{id:'q',mode:'EXTERNAL',dependencies:['b'],blockers:[]}]};
 assert.equal(nextTask(project,plan,[]).task.id,'a');
 assert.equal(nextTask(project,plan,[{activityId:'a'}]).task.id,'b');
 assert.equal(nextTask(project,plan,[{activityId:'a'},{activityId:'b'}]).phase,'HUMAN_REQUIRED');
 assert.equal(nextTask(project,{activities:[{...plan.activities[0],blockers:['API key']}]},[]).phase,'HUMAN_REQUIRED');
});
test('v6.9 exact stage scope preserves prior tests, CI and contracts',()=>{
 for(const [wbs,rule] of Object.entries(stages)){
 const files=rule.required.map(filename=>({filename,status:filename.includes('/test/')?'added':'modified'}));
 assert.equal(allowedChanges(wbs,files),true);
 assert.equal(allowedChanges(wbs,[...files,{filename:'.github/workflows/ci.yml',status:'modified'}]),false);
 assert.equal(allowedChanges(wbs,files.slice(1)),false);
 if(files.some(x=>x.filename.includes('/test/')))assert.equal(allowedChanges(wbs,files.map(x=>({...x,status:'modified'}))),false);
 }
});

test('v6.10.3 resolves only the observed duplicate contract prerequisite with CI evidence',()=>{
 const project={activities:[{id:'a',wbs:'T01.001',scope:'DEVELOPMENT'},{id:'b',wbs:'T02.001',scope:'DEVELOPMENT'}]};
 const text='Contratos T01.001 deben estar aceptados antes de comenzar.';
 const a={id:'a',mode:'AGENT',dependencies:[],blockers:[]},b={id:'b',mode:'AGENT',dependencies:['a'],blockers:[text]};
 const plan={activities:[a,b]},proof={activityId:'a',wbs:'T01.001',conclusion:'success',contractVerified:true,commit:'a'.repeat(40),runId:'123'};
 assert.equal(nextTask(project,plan,[]).task.id,'a');
 assert.equal(nextTask(project,plan,[{activityId:'a'}]).phase,'HUMAN_REQUIRED');
 const n=nextTask(project,plan,[proof]);assert.equal(n.phase,'NEXT_READY');assert.deepEqual(n.task.blockers,[]);assert.equal(n.task.resolvedBlockers[0].runId,'123');assert.deepEqual(b.blockers,[text]);
 for(const other of ['Falta credencial de GitHub','Contratos T01.001 deben estar aceptados antes de comenzar. Requiere aprobación del cliente.'])assert.equal(nextTask(project,{activities:[a,{...b,blockers:[text,other]}]},[proof]).phase,'HUMAN_REQUIRED');
 assert.equal(nextTask(project,{activities:[a,{...b,mode:'HUMAN'}]},[proof]).phase,'HUMAN_REQUIRED');
 assert.equal(nextTask(project,{activities:[a,{...b,dependencies:[]}]},[proof]).phase,'HUMAN_REQUIRED');
});

test('v6.10.4 explicit classification is reusable across tasks but requires every dependency CI',()=>{
 const project={activities:[{id:'a',wbs:'T01.001',scope:'DEVELOPMENT'},{id:'b',wbs:'T02.001',scope:'DEVELOPMENT'},{id:'c',wbs:'T02.002',scope:'DEVELOPMENT'},{id:'q',wbs:'T03.002',scope:'EXTERNAL'}]};
 const plan={activities:[{id:'a',mode:'AGENT',dependencies:[],blockers:[]},{id:'b',mode:'AGENT',dependencies:['a'],blockers:['Prerequisito A']},{id:'c',mode:'AGENT',dependencies:['a','b'],blockers:['Prerequisito B','Falta permiso']},{id:'q',mode:'EXTERNAL',dependencies:['c'],blockers:['QA humano']}]};
 const proof=(id,wbs)=>({activityId:id,wbs,conclusion:'success',contractVerified:true,commit:'a'.repeat(40),runId:'123'});
 const review=validateDependencyReview(project,plan,[],[{activityId:'b',index:0,text:'Prerequisito A'},{activityId:'c',index:0,text:'Prerequisito B'}]);
 assert.equal(nextTask(project,plan,[proof('a','T01.001')],review).phase,'NEXT_READY');
 assert.equal(nextTask(project,plan,[proof('a','T01.001'),{activityId:'b'}],review).task.blockers.length,2);
 const next=nextTask(project,plan,[proof('a','T01.001'),proof('b','T02.001')],review);assert.equal(next.phase,'HUMAN_REQUIRED');assert.deepEqual(next.task.blockers,['Falta permiso']);
 assert.throws(()=>validateDependencyReview(project,plan,[],[{activityId:'q',index:0,text:'QA humano'}]));assert.throws(()=>validateDependencyReview(project,plan,[],[{activityId:'c',index:0,text:'Alterado'}]));
});
