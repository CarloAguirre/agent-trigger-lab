import test from 'node:test';
import assert from 'node:assert/strict';
import * as typed from '../apps/web/src/plan-view.ts';
import * as legacy from '../apps/web/src/plan-view.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const src=fileURLToPath(new URL('../apps/web/src/',import.meta.url));
test('Planning projections and UI use one typed implementation',()=>{
 assert.deepEqual(Object.keys(typed),Object.keys(legacy));
 for(const key of Object.keys(typed))assert.strictEqual(typed[key],legacy[key]);
 for(const name of ['Planner','PlanningChannel']){
  assert.match(readFileSync(join(src,name+'.jsx'),'utf8'),new RegExp("from '\\./"+name+"\\.tsx'"));
  assert.ok(readFileSync(join(src,name+'.tsx'),'utf8').length>0);
 }
 for(const file of readdirSync(src).filter(n=>/\.[jt]sx$/.test(n))){
  assert.doesNotMatch(readFileSync(join(src,file),'utf8'),/from ['"]\.\/(?:plan-view\.mjs|Planner\.jsx|PlanningChannel\.jsx)['"]/,file);
 }
});
test('Typed roadmap projections preserve missing predecessors and separate review from execution',()=>{
 const item={id:'row1',scope:'DEVELOPMENT'},state={phase:'PLAN_REVIEWED',context:{activities:[{id:'row1',title:'First'}]},plan:{activities:[{id:'row1',mode:'AGENT',dependencies:['missing'],blockers:[]}]}};
 const rows=typed.planRows(state);
 assert.equal(rows[0].source.title,'First');
 assert.deepEqual(rows[0].predecessors,[undefined]);
 assert.equal(typed.plannedStatus(rows[0],state.phase,true),'Con dependencias');
 assert.equal(typed.roadmapActivity(item,state,true).status,'Pendiente');
 assert.equal(typed.roadmapActivity(item,state,false).plan,null);
 assert.deepEqual(typed.planRows(null),[]);
});
