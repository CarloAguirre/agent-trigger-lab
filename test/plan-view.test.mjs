import test from 'node:test';
import assert from 'node:assert/strict';
import {isCurrentPlan,planRows,planCounts,plannedStatus,buildPrompt} from '../apps/web/src/plan-view.mjs';
const project={id:'p',source:{sha256:'edt'}},config={github:{repository:'a/b',baseSha:'sha',branch:'main',workflow:{id:1}},pstack:{repository:'a/p',ref:'pin'},chat:{url:'https://chatgpt.com/c/example'}};
const state={phase:'PLAN_REVIEWED',pstackRef:'pin',chatUrl:config.chat.url,context:{projectId:'p',edtSha:'edt',repository:{name:'a/b',sha:'sha',branch:'main',workflow:{id:1}},methodology:{repository:'a/p'},activities:[{id:'a',wbs:'T1'},{id:'b',wbs:'T2'},{id:'c',wbs:'T3'}]},plan:{activities:[{id:'a',mode:'AGENT',dependencies:[],blockers:[]},{id:'b',mode:'MIXED',dependencies:['a'],blockers:[]},{id:'c',mode:'EXTERNAL',dependencies:['b'],blockers:[]}]}};
test('v6.6.1 plan view retains topological order, source IDs, categories and conservative statuses',()=>{
 const rows=planRows(state);assert.deepEqual(rows.map(r=>r.id),['a','b','c']);assert.equal(rows[1].predecessors[0].wbs,'T1');assert.deepEqual(planCounts(rows),{agent:1,mixed:1,human:0,external:1});
 assert.equal(plannedStatus(rows[0],'AWAITING_REVIEW',true),'Por revisar');assert.equal(plannedStatus(rows[0],'PLAN_REVIEWED',true),'Sin dependencias');assert.equal(plannedStatus(rows[1],'PLAN_REVIEWED',true),'Con dependencias');assert.equal(plannedStatus(rows[2],'PLAN_REVIEWED',true),'Fuera de ejecución');assert.equal(plannedStatus(rows[0],'PLAN_REVIEWED',false),'Plan desactualizado');
});
test('v6.6.1 detects locally stale project integration snapshot and keeps prompt explicit',()=>{
 assert.equal(isCurrentPlan(state,project,config),true);assert.equal(isCurrentPlan(null,project,config),false);
 for(const changed of [{...config,github:{...config.github,baseSha:'new'}},{...config,pstack:{...config.pstack,ref:'new'}},{...config,chat:{url:'other'}},{}])assert.equal(isCurrentPlan(state,project,changed),false);
 assert.match(buildPrompt(state.context),/no ejecutes herramientas ni modifiques repositorios/);assert.ok(buildPrompt(state.context).includes(JSON.stringify(state.context,null,2)));
});

test('generic plan remains current without a chat URL or after changing the optional shortcut',()=>{
 const generic={...state,context:{...state.context,schema:2}};
 const {chat,...noChat}=config;
 assert.equal(isCurrentPlan(generic,project,noChat),true);
 assert.equal(isCurrentPlan(generic,project,{...noChat,chat:{url:''}}),true);
 assert.equal(isCurrentPlan(generic,project,{...noChat,chat:{url:'other'}}),true);
 assert.equal(isCurrentPlan(state,project,noChat),false);
 assert.equal(isCurrentPlan(generic,project,{...noChat,github:{...noChat.github,baseSha:'changed'}}),false);
});
