import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import http from 'node:http';
import {createNestControl} from '../apps/api/dist/nest/bootstrap.js';
import {createProjects} from '../apps/api/src/project-workspace.mjs';
import {createIntegrations} from '../apps/api/src/integrations.mjs';
import {createPlanner,methodology} from '../apps/api/src/planner.mjs';
import {createPlanningBridge} from '../apps/mcp/src/planning-bridge.mjs';
import {WEB_ORIGIN} from '@agent/contracts';

test('Nest planning HTTP preserves exact proposal hash, review gates, DAG and scoped channel exchange',async t=>{
 const stateRoot=mkdtempSync(join(tmpdir(),'nest-planning-'));
 const repository='Example/app',branch='develop',sha='a'.repeat(40),workflow={id:123,name:'CI',path:'.github/workflows/ci.yml',state:'active'};
 const activities=[{id:'row5',row:5,wbs:'T01',title:'Contracts',role:'TL',team:'Desarrollo',stage:'T01',phase:'Dev',module:'M',submodule:'S',source:'EDT',hours:5,roleHours:5,description:'Implement',scope:'DEVELOPMENT',status:'IMPORTED'},{id:'row6',row:6,wbs:'T02',title:'Review',role:'QA',team:'QA',stage:'T02',phase:'QA',module:'M',submodule:'S',source:'EDT',hours:2,roleHours:2,description:'Review',scope:'EXTERNAL',status:'IMPORTED'}];
 const store=createProjects(stateRoot);
 const create=()=>store.save({name:'Synthetic',filename:'sample.xlsx',digest:'c'.repeat(64),parsed:{headerRow:4,activities,stages:[],assumptions:[],weekly:[],warnings:[]}});
 const a=create(),b=create();
 let pause=null,entered=null,calls=[];
 const gh=async args=>{
  calls.push(args);assert.equal(args[0],'api');assert.equal(args.length,2);
  const p=args[1];
  if(p==='user')return {login:'example'};
  if(p==='repos/'+repository)return {full_name:repository,default_branch:branch,permissions:{pull:true,push:true}};
  if(p==='repos/'+repository+'/branches?per_page=100')return [{name:branch,commit:{sha}}];
  if(p==='repos/'+repository+'/actions/workflows?per_page=100')return {workflows:[workflow]};
  if(p==='repos/'+repository+'/commits/'+branch){if(pause){entered?.();await pause;}return {sha,commit:{tree:{sha:'b'.repeat(40)}}};}
  if(p==='repos/'+methodology.repository+'/commits/'+methodology.commit)return {sha:methodology.commit};
  if(p.startsWith('repos/'+repository+'/git/trees/'))return {tree:[{type:'blob',path:'src/contracts.ts'},{type:'blob',path:'.env'}]};
  throw Error('Unexpected GitHub read');
 };
 const integrations=createIntegrations(stateRoot,{gh});
 for(const p of [a,b]){
  await integrations.configureGithub(p.id,{repository,branch,workflowId:123});
  integrations.configurePstack(p.id,{repository:methodology.repository,ref:methodology.commit});
 }
 const bridge=createPlanningBridge();
 const {server}=await createNestControl({stateRoot,token:'d'.repeat(64),integrationOptions:{gh},planningBridge:async data=>bridge.admin(data)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));rmSync(stateRoot,{recursive:true,force:true});});
 function req(id,path,{data,raw,auth=true,origin=WEB_ORIGIN,host='127.0.0.1:3000'}={}){
  return new Promise((resolve,reject)=>{
   const body=raw??(data===undefined?undefined:JSON.stringify(data));
   const r=http.request({hostname:'127.0.0.1',port:server.address().port,path:'/api/projects/'+id+'/'+path,method:body===undefined?'GET':'POST',headers:{Host:host,...(origin?{Origin:origin}:{}),...(auth?{Authorization:'Bearer '+'d'.repeat(64)}:{}),...(body===undefined?{}:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)})}},res=>{
    let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(raw)}));
   });r.on('error',reject);r.end(body);
  });
 }
 const proposal=c=>({activities:[
  {paths:[],principles:['prove-it-works'],blockers:[],validation:'Review in browser',acceptance:['Visible result'],dependencies:['row5'],objective:'Review',mode:'EXTERNAL',id:'row6'},
  {paths:['src/contracts.ts'],principles:['sequence-verifiable-units'],blockers:[],validation:'npm test',acceptance:['Tests pass'],dependencies:[],objective:'Implement',mode:'AGENT',id:'row5'}
 ],contextHash:c.contextHash});
 assert.equal((await req(a.id,'planner',{auth:false})).status,401);
 assert.equal((await req(a.id,'planner/context',{data:{},origin:null})).status,403);
 assert.equal((await req(a.id,'planner/context',{data:{},host:'external.test'})).status,403);
 assert.equal((await req(a.id,'planner/context',{data:{extra:1}})).status,400);
 assert.deepEqual((await req(a.id,'planner')).body,{planner:null});
 assert.equal((await req('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','planner')).status,400);
 let release;pause=new Promise(r=>{release=r});const started=new Promise(r=>{entered=r});
 const pending=req(a.id,'planner/context',{data:{}});
 await started;
 try{assert.equal((await req(a.id,'planning-channel/dispatch',{data:{}})).status,409);}
 finally{release();pause=null;entered=null;}
 const ctx=await pending;assert.equal(ctx.status,200,JSON.stringify(ctx.body));
 const c=ctx.body.planner.context;assert.equal(c.schema,2);assert.deepEqual(c.repository.paths,['src/contracts.ts']);
 assert.equal((await req(a.id,'planner/approve',{data:{proposalHash:'f'.repeat(64)}})).status,400);
 const p=proposal(c);
 for(const mutate of [
  x=>x.activities[1].dependencies=['row6'],
  x=>x.activities[1].paths=['.github/workflows/ci.yml'],
  x=>delete x.activities[1].paths,
  x=>x.activities[0].paths=['src/qa.ts'],
  x=>x.activities[0].mode='AGENT',
  x=>x.activities[1].blockers=[123],
  x=>x.activities[1].extra=true,
  x=>x.activities.pop(),
  x=>x.contextHash='f'.repeat(64),
 ]){
  const bad=structuredClone(p);mutate(bad);assert.equal((await req(a.id,'planner/proposal',{data:bad})).status,400);
 }
 const raw=JSON.stringify(p).replace('"id":"row5"','"id":"row5","__proto__":{}');
 assert.equal((await req(a.id,'planner/proposal',{raw})).status,400);
 assert.equal((await req(a.id,'planner/proposal',{data:{...p,extra:'x'.repeat(150001)}})).status,400);
 assert.equal((await req(a.id,'planner')).body.planner.phase,'CONTEXT_READY');
 const proposed=await req(a.id,'planner/proposal',{data:p});assert.equal(proposed.status,200,JSON.stringify(proposed.body));
 const plan=proposed.body.planner.plan;
 assert.equal(plan.proposalHash,createHash('sha256').update(JSON.stringify(p)).digest('hex'));
 assert.deepEqual(plan.order,['row5','row6']);assert.deepEqual(plan.activities[1].blockers,[]);
 assert.equal(proposed.body.planner.phase,'AWAITING_REVIEW');
 assert.equal((await req(a.id,'planner/approve',{data:{proposalHash:'f'.repeat(64)}})).status,400);
 integrations.configurePstack(a.id,{repository:methodology.repository,ref:'main'});
 assert.equal((await req(a.id,'planner/approve',{data:{proposalHash:plan.proposalHash}})).status,400);
 integrations.configurePstack(a.id,{repository:methodology.repository,ref:methodology.commit});
 assert.equal((await req(a.id,'planner/approve',{data:{proposalHash:plan.proposalHash}})).body.planner.phase,'PLAN_REVIEWED');
 assert.equal(createPlanner(stateRoot).get(a.id).phase,'PLAN_REVIEWED');
 assert.equal((await req(a.id,'planner/approve',{data:{proposalHash:plan.proposalHash}})).status,400);
 const dispatched=await req(b.id,'planning-channel/dispatch',{data:{}});assert.equal(dispatched.status,200,JSON.stringify(dispatched.body));
 const job=dispatched.body.job;assert.equal(job.phase,'WAITING_CHAT');assert.ok(job.ticket);
 const pendingStatus=await req(b.id,'planning-channel/sync',{data:{}});assert.equal(pendingStatus.body.job.ticket,undefined);
 const remoteContext=bridge.claim(job.ticket,2);assert.equal(remoteContext.projectId,b.id);
 assert.throws(()=>bridge.claim(job.ticket,2));
 const submitted=proposal(remoteContext);bridge.submit(job.ticket,submitted,2);
 const synced=await req(b.id,'planning-channel/sync',{data:{}});assert.equal(synced.status,200,JSON.stringify(synced.body));
 assert.equal(synced.body.job.phase,'REGISTERED');assert.equal(synced.body.job.ticket,undefined);assert.equal(synced.body.job.proposal,undefined);
 assert.equal(synced.body.planner.phase,'AWAITING_REVIEW');assert.equal(synced.body.planner.plan.proposalHash,createHash('sha256').update(JSON.stringify(submitted)).digest('hex'));
 assert.equal((await req(b.id,'planning-channel/cancel',{data:{}})).status,200);
 assert.equal(createPlanner(stateRoot).get(b.id).phase,'AWAITING_REVIEW');
 assert.ok(calls.every(x=>x[0]==='api'&&x.length===2));
});
