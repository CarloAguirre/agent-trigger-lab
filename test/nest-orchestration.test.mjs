import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {createNestControl} from '../apps/api/dist/bootstrap.js';
import {createProjects} from '../apps/api/src/project-workspace.mjs';
import {createIntegrations} from '../apps/api/src/integrations.mjs';
import {methodology,validatePlan} from '../apps/api/src/planner.mjs';
import {createActivityBridge} from '../apps/mcp/src/activity-bridge.mjs';
import {WEB_ORIGIN,RunnerPhase} from '@agent/contracts';

test('Nest runner HTTP preserves approval, ticket visibility, CI repair and human acceptance',async t=>{
 const stateRoot=mkdtempSync(join(tmpdir(),'nest-runner-'));
 const repository='Example/sandbox',baseBranch='develop',base='a'.repeat(40),failed='b'.repeat(40),fixed='c'.repeat(40),workflow={id:53,name:'CI',path:'.github/workflows/quality.yaml',state:'active'};
 const activities=[{id:'row5',row:5,wbs:'T01',title:'Contracts',role:'TL',team:'Desarrollo',stage:'T01',phase:'Dev',module:'M',submodule:'S',source:'EDT',hours:5,roleHours:5,description:'Implement',scope:'DEVELOPMENT',status:'IMPORTED'},{id:'row6',row:6,wbs:'T02',title:'Review',role:'QA',team:'QA',stage:'T02',phase:'QA',module:'M',submodule:'S',source:'EDT',hours:2,roleHours:2,description:'Review',scope:'EXTERNAL',status:'IMPORTED'}];
 const project=createProjects(stateRoot).save({name:'Synthetic',filename:'sample.xlsx',digest:'d'.repeat(64),parsed:{headerRow:4,activities,stages:[],assumptions:[],weekly:[],warnings:[]}});
 const id=project.id,branch='experiment/project-'+id,calls=[];let remote=base;
 const run=(sha,runId,conclusion)=>({id:runId,head_sha:sha,head_branch:branch,workflow_id:53,event:'push',run_attempt:1,status:'completed',conclusion});
 const gh=async args=>{
  calls.push(args);const p=args[1];
  if(p==='user')return {login:'example'};
  if(p==='repos/'+repository)return {full_name:repository,default_branch:baseBranch,permissions:{pull:true,push:true}};
  if(p==='repos/'+repository+'/branches?per_page=100')return [{name:baseBranch,commit:{sha:base}}];
  if(p==='repos/'+repository+'/actions/workflows?per_page=100')return {workflows:[workflow]};
  if(p.endsWith('/branches/'+baseBranch))return {commit:{sha:base}};
  if(p.includes('/branches/'))return {commit:{sha:remote}};
  if(p.endsWith('/actions/workflows/53'))return workflow;
  if(p.endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:base}};
  if(p.endsWith('/commits/'+failed))return {sha:failed,parents:[{sha:base}],files:[{filename:'src/contracts.ts',status:'modified'}]};
  if(p.endsWith('/commits/'+fixed))return {sha:fixed,parents:[{sha:failed}],files:[{filename:'src/contracts.ts',status:'modified'}]};
  if(p.endsWith('/actions/runs/100'))return run(failed,100,'failure');
  if(p.includes('/runs?'))return {workflow_runs:[remote===failed?run(failed,100,'failure'):run(fixed,101,'success')]};
  if(p.includes('/jobs?'))return {total_count:1,jobs:[{head_sha:remote,conclusion:'success'}]};
  throw Error('Unexpected simulated GitHub call '+p);
 };
 const integrations=createIntegrations(stateRoot,{gh});
 await integrations.configureGithub(id,{repository,branch:baseBranch,workflowId:53});
 integrations.configurePstack(id,{repository:methodology.repository,ref:methodology.commit});
 const context={schema:2,projectId:id,projectName:project.name,edtSha:project.source.sha256,contextHash:'e'.repeat(64),repository:{name:repository,branch:baseBranch,sha:base,workflow,paths:['src/contracts.ts']},methodology,activities,assumptions:[],stages:[]};
 const proposal={contextHash:context.contextHash,activities:activities.map((a,i)=>({id:a.id,mode:i?'EXTERNAL':'AGENT',objective:a.title,dependencies:i?['row5']:[],acceptance:['Observable result'],validation:'CI and review',blockers:[],principles:['prove-it-works'],paths:i?[]:['src/contracts.ts']}))};
 const plan=validatePlan(context,proposal),dir=join(stateRoot,'planner-v66');mkdirSync(dir);
 const planFile=join(dir,id+'.json'),stored={phase:'AWAITING_REVIEW',context,plan,pstackRef:methodology.commit,createdAt:new Date().toISOString()};
 writeFileSync(planFile,JSON.stringify(stored));
 const bridge=createActivityBridge();
 const token='a'.repeat(64);
 const {server}=await createNestControl({stateRoot,token,integrationOptions:{gh},runnerOptions:{bridge:async data=>bridge.admin(data),interval:15}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));rmSync(stateRoot,{recursive:true,force:true});});
 const basePath='/api/projects/'+id+'/runner';
 function req(action='',{data,raw,auth=true,origin=WEB_ORIGIN,host='127.0.0.1:3000',path=basePath,contentType='application/json'}={}){
  return new Promise((resolve,reject)=>{
   const body=raw??(data===undefined?undefined:JSON.stringify(data));
   const r=http.request({hostname:'127.0.0.1',port:server.address().port,path:path+(action?'/'+action:''),method:body===undefined?'GET':'POST',headers:{Host:host,...(origin?{Origin:origin}:{}),...(auth?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':contentType,'Content-Length':Buffer.byteLength(body)})}},res=>{
    let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(raw)}));
   });r.on('error',reject);r.end(body);
  });
 }
 async function until(phase){
  for(let i=0;i<200;i++){const r=await req();assert.equal(r.status,200);if(r.body.runner?.phase===phase)return r.body; if(r.body.runner?.phase==='BLOCKED')throw Error(r.body.runner.message);await new Promise(r=>setTimeout(r,10));}
  throw Error('Runner did not reach '+phase);
 }
 const writes=()=>calls.filter(a=>a.includes('POST')).length;
 assert.equal((await req('',{auth:false})).status,401);
 const gallery=basePath+'/visual/12345678-1234-1234-1234-123456789abc/initial/1440/diff';
 assert.equal((await req('',{path:gallery,auth:false})).status,401);
 assert.equal((await req('',{path:gallery})).status,404);
 assert.equal((await req('start',{data:{},origin:null})).status,403);
 assert.equal((await req('start',{data:{},host:'evil.example'})).status,403);
 assert.equal((await req('start',{data:{extra:true}})).status,400);
 assert.equal((await req('start',{raw:'{"__proto__":{}}'})).status,400);
 assert.equal((await req('start',{data:{extra:'x'.repeat(150001)}})).status,400);
 assert.equal((await req('start',{data:{},contentType:'text/plain'})).status,400);
 assert.equal((await req('start')).status,405);
 assert.equal((await req('start',{data:{}})).status,400);
 assert.equal(writes(),0);
 assert.equal((await req()).body.runner,null);
 const approved=await req('',{path:'/api/projects/'+id+'/planner/approve',data:{proposalHash:plan.proposalHash}});
 assert.equal(approved.status,200);
 const started=await req('start',{data:{}});assert.equal(started.status,200,JSON.stringify(started.body));
 assert.equal(started.body.runner.phase,RunnerPhase.WAITING_COMMIT);assert.equal(started.body.runner.branch,branch);assert.ok(started.body.ticket);
 assert.equal((await req()).body.ticket,started.body.ticket);
 assert.equal((await req('start',{data:{}})).status,400);assert.equal(writes(),1);
 const activate=ticket=>{
  const session=bridge.sessionCall({action:'arm',code:ticket},2);
  const ready=bridge.sessionCall({action:'poll',code:session.token},2);
  assert.equal(bridge.claim(ready.ticket,2).base,remote);return session.token;
 };
 activate(started.body.ticket);
 assert.equal((await req()).body.ticket,undefined);
 assert.equal((await req('stop',{data:{}})).body.runner.phase,'STOPPED');
 assert.equal((await req()).body.ticket,undefined);
 const resumed=await req('resume',{data:{}});assert.equal(resumed.status,200,JSON.stringify(resumed.body));assert.notEqual(resumed.body.ticket,started.body.ticket);
 activate(resumed.body.ticket);remote=failed;
 const failure=await until('CI_FAILED');assert.equal(failure.runner.history.length,0);assert.equal(failure.ticket,undefined);
 assert.equal((await req('resume',{data:{}})).status,400);
 const repair=await req('repair',{data:{}});assert.equal(repair.status,200,JSON.stringify(repair.body));assert.equal(repair.body.runner.activityBase,failed);
 activate(repair.body.ticket);remote=fixed;
 const human=await until('HUMAN_REQUIRED');
 assert.equal(human.runner.history.length,1);assert.equal(human.runner.history[0].commit,fixed);
 assert.equal((await req('resolve-human',{data:{proposalHash:plan.proposalHash,activityId:'row6',evidence:' '}})).status,400);
 assert.equal((await req('resolve-human',{data:{proposalHash:'f'.repeat(64),activityId:'row6',evidence:'Reviewed'}})).status,400);
 assert.equal((await req('review-dependencies',{data:{proposalHash:plan.proposalHash,selections:[{activityId:'row6',index:0,text:'x'}]}})).status,400);
 const done=await req('resolve-human',{data:{proposalHash:plan.proposalHash,activityId:'row6',evidence:'Reviewed in browser'}});
 assert.equal(done.status,200,JSON.stringify(done.body));assert.equal(done.body.runner.phase,'PROJECT_COMPLETED');
 assert.equal(done.body.runner.history.at(-1).conclusion,'human_accepted');assert.equal(writes(),1);
});

test('Nest runner retains legacy record selection without general authorization or live external calls',async t=>{
 const stateRoot=mkdtempSync(join(tmpdir(),'nest-legacy-runner-'));
 const project=createProjects(stateRoot).save({name:'Legacy synthetic',filename:'sample.xlsx',digest:'a'.repeat(64),parsed:{headerRow:4,activities:[],stages:[],assumptions:[],weekly:[],warnings:[]}});
 const dir=join(stateRoot,'runner-v68');mkdirSync(dir);
 const record={projectId:project.id,phase:'STOPPED',executionId:'old',proposalHash:'b'.repeat(64),repository:'Example/legacy',base:'a'.repeat(40),branch:'experiment/taskflow-'+project.id,audit:[]};
 writeFileSync(join(dir,project.id+'.json'),JSON.stringify(record));
 const {server}=await createNestControl({stateRoot,token:'a'.repeat(64),integrationOptions:{gh:async()=>{throw Error('No live reads');}},runnerOptions:{bridge:async()=>{throw Error('No live bridge');}}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));rmSync(stateRoot,{recursive:true,force:true});});
 // Node fetch may replace Host with the ephemeral listener port. Use the
 // same explicit Host HTTP client as the other local-boundary tests.
 const {status,data}=await new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path:'/api/projects/'+project.id+'/runner',headers:{Host:'127.0.0.1:3000',Authorization:'Bearer '+'a'.repeat(64)}},res=>{
   let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(raw)}));
  });req.on('error',reject);req.end();
 });
 assert.equal(status,200);assert.deepEqual(data.runner,record);assert.equal(data.session,'NONE');assert.equal(data.ticket,undefined);
});

test('async orchestration port does not require a planner lookup to stop a recorded execution',async()=>{
 const {OrchestrationService}=await import('../apps/api/dist/modules/orchestration/orchestration.service.js');
 for(const generalRecord of [true,false]){
  const id='fixture',record={projectId:id,phase:'WAITING_COMMIT'},stopped={...record,phase:'STOPPED'};
  let stopCalls=0;
  const existing={get:()=>record,stopConfirmed:async()=>{stopCalls++;return stopped;}};
  const absent={get:()=>null};
  const service=new OrchestrationService({
   project:async()=>({id}),
   config:async()=>{throw Error('Stop must not load integration configuration');},
   plan:async()=>{throw Error('Existing execution must not require planner lookup');},
   general:generalRecord?existing:absent,legacy:generalRecord?absent:existing,
  });
  assert.deepEqual(await service.stop(id),{runner:stopped});
  assert.equal(stopCalls,1);
 }
});
