import test from 'node:test';
import assert from 'node:assert/strict';
import {roadmapActivity} from '../apps/web/src/plan-view.mjs';
test('unified roadmap preserves activity identity, shows pending without plan and never claims execution',()=>{
 const a={id:'row5',scope:'DEVELOPMENT'},b={id:'row6',scope:'DEVELOPMENT'},qa={id:'row7',scope:'EXTERNAL'};
 const p={id:'row5',mode:'AGENT'},state={phase:'AWAITING_REVIEW',plan:{activities:[p]}};
 assert.deepEqual(roadmapActivity(a,null,false),{status:'Pendiente',plan:null,sequence:null});
 assert.equal(roadmapActivity(a,state,true).status,'Por revisar');
 assert.equal(roadmapActivity(a,{...state,phase:'PLAN_REVIEWED'},true).status,'Pendiente');
 assert.equal(roadmapActivity(a,state,false).plan,null);
 assert.equal(roadmapActivity(b,state,true).plan,null);
 assert.equal(roadmapActivity(qa,state,true).status,'Otro equipo');
});
