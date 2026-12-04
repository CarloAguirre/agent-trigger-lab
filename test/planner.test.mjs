import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildContext,createPlanner,validatePlan} from '../apps/api/src/planner.mjs';
const id='12345678-1234-1234-1234-123456789abc',sha='a'.repeat(40),pinned='d478a0dd244b72c5bbac8c98b132c373a3502375';
const project={id,name:'Synthetic',source:{sha256:'c'.repeat(64)},activities:[{id:'row5',wbs:'T01',row:5,title:'Contracts',scope:'DEVELOPMENT',role:'TL',stage:'T01',description:'Define contracts'},{id:'row6',wbs:'T02',row:6,title:'QA',scope:'EXTERNAL',role:'QA',stage:'T02',description:'Review'}],assumptions:[],stages:[]};
const config={github:{repository:'Example/app',branch:'main',baseSha:sha,workflow:{id:1,name:'CI',path:'.github/workflows/ci.yml'}},chat:{url:'https://chatgpt.com/c/example-123456'},pstack:{repository:'CarloAguirre/pstack',ref:pinned}};
const gh=async args=>{const path=args[1];if(path==='repos/Example/app/commits/main')return {sha,commit:{tree:{sha:'b'.repeat(40)}}};if(path==='repos/CarloAguirre/pstack/commits/'+pinned)return {sha:pinned};if(path.startsWith('repos/Example/app/git/trees/'))return {tree:[{type:'blob',path:'apps/api/src/main.ts'},{type:'blob',path:'apps/api/.env'},{type:'blob',path:'apps/api/private.key'}]};throw Error('unexpected '+path)};
const proposal=c=>({contextHash:c.contextHash,activities:[{id:'row6',mode:'EXTERNAL',objective:'Review behavior',dependencies:['row5'],acceptance:['Visible result'],validation:'Browser review',blockers:['Human reviewer'],principles:['prove-it-works']},{id:'row5',mode:'AGENT',objective:'Define contracts',dependencies:[],acceptance:['Build succeeds'],validation:'npm run build',blockers:[],principles:['sequence-verifiable-units']}]});
test('v6.6 context resolves pinned refs and excludes secret paths',async()=>{
 const c=await buildContext(project,config,{gh});assert.deepEqual(c.repository.paths,['apps/api/src/main.ts']);assert.equal(c.methodology.commit,pinned);assert.equal(c.activities[1].scope,'EXTERNAL');
 await assert.rejects(()=>buildContext(project,{...config,github:{...config.github,baseSha:'d'.repeat(40)}},{gh}),/rama base cambió/);
 await assert.rejects(()=>buildContext(project,{...config,pstack:{...config.pstack,ref:'main'}},{gh:async a=>a[1].includes('pstack')?{sha:'f'.repeat(40)}:gh(a)}),/commit auditado/);
});
test('v6.6 plan orders DAG, rejects cycles, duplicates, missing rows, unauthorized modes and unknown principles',async()=>{
 const c=await buildContext(project,config,{gh});const p=proposal(c);assert.deepEqual(validatePlan(c,p).order,['row5','row6']);
 for(const alter of [x=>x.activities.pop(),x=>x.activities[1].id='row6',x=>x.activities[1].dependencies=['row6'],x=>x.activities[0].mode='AGENT',x=>x.activities[1].principles=['unknown'],x=>x.contextHash='wrong',x=>x.activities[1].acceptance=[]]){const q=structuredClone(p);alter(q);assert.throws(()=>validatePlan(c,q))}
});
test('v6.6 persists reviewed plan and prevents stale or unapproved transition',async t=>{
 const root=mkdtempSync(join(tmpdir(),'planner-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const s=createPlanner(root,{gh});const c=await s.prepare(project,config);assert.equal(c.phase,'CONTEXT_READY');assert.throws(()=>s.approve(project,config,{proposalHash:'wrong'}));const p=s.propose(project,config,proposal(c.context));assert.equal(p.phase,'AWAITING_REVIEW');assert.throws(()=>s.approve(project,{...config,chat:{url:'https://chatgpt.com/c/different'}},{proposalHash:p.plan.proposalHash}),/obsoleto/);assert.throws(()=>s.approve(project,config,{proposalHash:'wrong'}));s.approve(project,config,{proposalHash:p.plan.proposalHash});assert.equal(createPlanner(root).get(id).phase,'PLAN_REVIEWED');
});
