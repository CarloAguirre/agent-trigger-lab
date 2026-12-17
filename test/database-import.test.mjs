import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DataSource} from 'typeorm';
import http from 'node:http';
import {createNestControl} from '../apps/api/dist/bootstrap.js';
import {RuntimeLease} from '../apps/api/dist/database/runtime-lease.js';
import {NestFactory} from '@nestjs/core';
import {DatabaseModule} from '../apps/api/dist/database/database.module.js';
import {HistoricalImportService} from '../apps/api/dist/database/historical-import.service.js';
import {inspectHistoricalSource} from '../apps/api/dist/database/historical-source.js';
import {ProjectSnapshotRepository} from '../apps/api/dist/modules/projects/repositories/project-snapshot.repository.js';
import {createProjectRunner} from '../apps/api/src/project-runner.mjs';
import {createActivityBridge} from '../apps/mcp/src/activity-bridge.mjs';
import {createRunner} from '../apps/api/src/runner-v68.mjs';
import {PILOT_EDT,PILOT_SHA} from '../packages/contracts/src/pilot-targets.mjs';
import {PostgresRunnerStore,PostgresPilotRunnerStore} from '../apps/api/dist/modules/orchestration/repositories/postgres-runner.store.js';
import {CurrentExecutionStateRepository} from '../apps/api/dist/modules/orchestration/repositories/current-execution-state.repository.js';
import {CurrentProjectStateRepository} from '../apps/api/dist/modules/projects/repositories/current-project-state.repository.js';
import {PostgresIntegrationStore} from '../apps/api/dist/modules/integrations/repositories/postgres-integration.store.js';
import {PostgresPlannerStore} from '../apps/api/dist/modules/planning/repositories/postgres-planner.store.js';
import {createProjects,parseEDT} from '../apps/api/src/project-workspace.mjs';
import {methodology,validatePlan} from '../apps/api/src/planner.mjs';

const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
function fixture(root){
 const digest='a'.repeat(64);
 const parsed=parseEDT({EDT_Detalle:[
 ['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Dev','QA','HH base','Descripción específica'],
 ['T01','A','Dev','M','S','Implementar','EDT','Dev','Desarrollo',5,0,5,'Código']
 ]},digest);
 const project=createProjects(root).save({name:'Import fixture',filename:'fixture.xlsx',digest,parsed});
 const id=project.id,at=new Date().toISOString(),a=project.activities[0],repository='Example/app',branch='develop',base='b'.repeat(40),workflow={id:123,name:'CI',path:'.github/workflows/ci.yml'};
 const context={schema:2,projectId:id,projectName:project.name,edtSha:digest,repository:{name:repository,branch,sha:base,workflow,paths:['src/app.ts']},methodology,activities:project.activities.map(({id,wbs,row,title,role,scope,stage,description})=>({id,wbs,row,title,role,scope,stage,description})),assumptions:project.assumptions,stages:project.stages};
 context.contextHash=hash(context);
 const plan=validatePlan(context,{contextHash:context.contextHash,activities:[{id:a.id,mode:'AGENT',objective:'Implement',dependencies:[],acceptance:['CI passes'],validation:'npm test',blockers:[],principles:['prove-it-works'],paths:['src/app.ts']}]});
 const state={phase:'PLAN_REVIEWED',context,pstackRef:methodology.commit,createdAt:at,plan,reviewedAt:at};
 const config={github:{repository,branch,baseSha:base,branchProtected:false,workflow,permissions:{pull:true,push:true,admin:false},login:'fixture',checkedAt:at},pstack:{repository:methodology.repository,ref:methodology.commit,configuredAt:at}};
 const runner={schema:2,projectId:id,executionId:randomUUID(),repository,baseBranch:branch,base,branch:'experiment/project-'+id,workflowId:123,workflowPath:workflow.path,proposalHash:plan.proposalHash,phase:'STOPPED',activityId:a.id,history:[],resolutions:[],audit:[{phase:'PREPARING',at},{phase:'STOPPED',at}]};
 const put=(dir,value)=>{mkdirSync(join(root,dir),{recursive:true});writeFileSync(join(root,dir,id+'.json'),JSON.stringify(value,null,2));};
 put('integrations-v65',config);put('planner-v66',state);put('runner-v7',runner);
 return {project,config,state,runner,put};
}
test('historical inventory rejects orphan files, active runners and malformed records without modifying source',t=>{
 const root=mkdtempSync(join(tmpdir(),'acc-inspect-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const f=fixture(root),before=inspectHistoricalSource(root);
 assert.equal(before.files.length,4);assert.equal(before.projects.length,1);assert.equal(inspectHistoricalSource(root).digest,before.digest);
 f.put('runner-v7',{...f.runner,phase:'WAITING_CI'});assert.throws(()=>inspectHistoricalSource(root),/Active historical runner/);
 f.put('runner-v7',f.runner);
 const orphan=join(root,'runner-v7',randomUUID()+'.json');writeFileSync(orphan,JSON.stringify(f.runner));assert.throws(()=>inspectHistoricalSource(root),/Orphan/);rmSync(orphan);
 const malformed=join(root,'planner-v66',f.project.id+'.json');writeFileSync(malformed,'{');assert.throws(()=>inspectHistoricalSource(root),/Invalid JSON/);
 assert.equal(existsSync(join(root,'migration-backups')),false);
});
const url=process.env.ACC_TEST_DATABASE_URL;
test('historical import diagnostic rolls back, explicit digest backs up and commits atomically, repeat is idempotent',{skip:!url&&!process.env.ACC_REQUIRE_DB_TESTS},async t=>{
 assert.ok(url,'ACC_TEST_DATABASE_URL is required');
 const root=mkdtempSync(join(tmpdir(),'acc-import-')),schema='acc_test_'+randomUUID().replaceAll('-',''),admin=new DataSource({type:'postgres',url,synchronize:false});
 await admin.initialize();let app;
 t.after(async()=>{try{if(app)await app.close();}finally{try{await admin.query('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE');}finally{await admin.destroy();rmSync(root,{recursive:true,force:true});}}});
 await admin.query('CREATE SCHEMA "'+schema+'"');
 app=await NestFactory.createApplicationContext(DatabaseModule.register(url,schema),{logger:false,abortOnError:false});
 const db=app.get(DataSource),service=app.get(HistoricalImportService),projects=app.get(ProjectSnapshotRepository);
 await db.runMigrations();
 const f=fixture(root),before=inspectHistoricalSource(root),id=f.project.id;
 const dry=await service.run(root);assert.equal(dry.mode,'diagnostic');assert.equal(dry.digest,before.digest);assert.equal(dry.records.execution.inserted,1);assert.equal(dry.currentStates.inserted,1);assert.equal(dry.executionStates.inserted,1);assert.equal(await projects.get(id),null);assert.equal(existsSync(join(root,'migration-backups')),false);
 await assert.rejects(()=>service.run(root,'f'.repeat(64)),/Source digest differs/);
 const imported=await service.run(root,dry.digest);assert.equal(imported.mode,'apply');assert.deepEqual(await projects.get(id),f.project);
 for(const source of before.files)assert.deepEqual(readFileSync(join(imported.backup,source.store,source.id+'.json')),source.bytes);
 assert.equal(inspectHistoricalSource(root).digest,before.digest);
 const again=await service.run(root,dry.digest);for(const r of Object.values(again.records))assert.deepEqual(r,{inserted:0,unchanged:1});assert.deepEqual(again.currentStates,{inserted:0,unchanged:1});assert.deepEqual(again.executionStates,{inserted:0,unchanged:1});
 // Another project plus a conflicting existing integration: all staged inserts
 // must roll back, independent of UUID ordering.
 const second=fixture(root);
 f.put('integrations-v65',{...f.config,pstack:{...f.config.pstack,ref:'main'}});
 const conflicting=inspectHistoricalSource(root);
 await assert.rejects(()=>service.run(root,conflicting.digest),/Import rolled back at integration/);
 assert.equal(await projects.get(second.project.id),null);
 assert.deepEqual(await projects.get(id),f.project);
 assert.equal(inspectHistoricalSource(root).digest,conflicting.digest);
 await t.test('pilot runner persists its fixed scope and CI in PostgreSQL without touching legacy JSON',async()=>{
  const separate=mkdtempSync(join(tmpdir(),'acc-pg-pilot-'));let runner;
  try{
   const rows=['T01.001','T02.001','T02.002','T02.003','T03.001','T03.002'];
   const parsed=parseEDT({EDT_Detalle:[
    ['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Dev','QA','HH base','Descripción específica'],
    ...rows.map(wbs=>[wbs,'A','Dev','M','S',wbs,'EDT','Dev','Desarrollo',5,0,5,'Código'])
   ]},PILOT_EDT);
   const project=createProjects(separate).save({name:'Synthetic pilot',filename:'pilot.xlsx',digest:PILOT_EDT,parsed});
   const id=project.id,at=new Date().toISOString(),repository='CarloAguirre/agent_test_app',workflow={id:123,name:'CI',path:'.github/workflows/ci.yml'};
   const config={github:{repository,branch:'main',baseSha:PILOT_SHA,branchProtected:false,workflow,permissions:{pull:true,push:true,admin:false},login:'fixture',checkedAt:at},chat:{url:'https://chatgpt.com/c/12345678-abcd',configuredAt:at},pstack:{repository:methodology.repository,ref:methodology.commit,configuredAt:at}};
   const ctx={schema:1,projectId:id,projectName:project.name,edtSha:PILOT_EDT,repository:{name:repository,branch:'main',sha:PILOT_SHA,workflow,paths:['packages/contracts/src/index.ts']},methodology,activities:project.activities.map(({id,wbs,row,title,role,scope,stage,description})=>({id,wbs,row,title,role,scope,stage,description})),assumptions:project.assumptions,stages:project.stages};
   ctx.contextHash=hash(ctx);
   const plan=validatePlan(ctx,{contextHash:ctx.contextHash,activities:project.activities.map((a,i)=>({id:a.id,mode:i?'HUMAN':'AGENT',objective:'Implement',dependencies:i?[project.activities[i-1].id]:[],acceptance:['CI passes'],validation:'CI',blockers:[],principles:['prove-it-works']}))});
   const planner={phase:'AWAITING_REVIEW',context:ctx,plan,pstackRef:config.pstack.ref,chatUrl:config.chat.url,createdAt:at};
   for(const [dir,value] of [['integrations-v65',config],['planner-v66',planner]]){mkdirSync(join(separate,dir));writeFileSync(join(separate,dir,id+'.json'),JSON.stringify(value));}
   const inventory=inspectHistoricalSource(separate);await service.run(separate,inventory.digest);
   const adapter=app.get(PostgresPilotRunnerStore),current=app.get(CurrentProjectStateRepository),runs=app.get(CurrentExecutionStateRepository),b=createActivityBridge(),calls=[];
   const branch='experiment/taskflow-'+id,head='b'.repeat(40),blob='c'.repeat(40),file='packages/contracts/src/index.ts';let remote=PILOT_SHA;
   const source="export interface HealthResponse {status:'ok'}\nexport interface Task {id:string;title:string;completed:boolean}\n/** title after trim, max 120 */\nexport interface CreateTaskDto {title:string}";
   const gh=async args=>{calls.push(args);const p=args[1];
    if(p.endsWith('/branches/main'))return {commit:{sha:PILOT_SHA}};
    if(p.endsWith('/actions/workflows/123'))return {...workflow,state:'active'};
    if(p.endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:PILOT_SHA}};
    if(p.includes('/branches/'))return {commit:{sha:remote}};
    if(p.endsWith('/commits/'+head))return {sha:head,parents:[{sha:PILOT_SHA}],files:[{filename:file,status:'modified',sha:blob}]};
    if(p.includes('/contents/'))return {encoding:'base64',content:Buffer.from(source).toString('base64'),sha:blob};
    if(p.includes('/runs?'))return {workflow_runs:[{id:123,head_sha:head,head_branch:branch,workflow_id:123,event:'push',run_attempt:1,status:'completed',conclusion:'success'}]};
    if(p.includes('/jobs?'))return {jobs:[{head_sha:head,conclusion:'success',name:'validate',steps:['Install','Build workspaces','Test'].map(name=>({name,conclusion:'success'}))}]};
    throw Error('Unexpected simulated call');
   };
   const options={storage:adapter,loadContext:id=>adapter.loadContext(id),projects:{get:async()=>project},integrations:{get:async id=>(await current.get(id)).integrations},planner:{get:async id=>(await current.get(id)).planner},gh,bridge:async d=>b.admin(d),interval:15,sequence:true};
   runner=createRunner(separate,options);
   const started=await runner.start(project,config);assert.equal(started.runner.phase,'WAITING_COMMIT');
   assert.equal((await runs.get(id,1)).state.phase,'WAITING_COMMIT');assert.equal(await runs.get(id,2),null);
   await runner.stopConfirmed(id);assert.equal(await runner.getTicket(id),undefined);assert.throws(()=>b.claim(started.ticket));
   await runner.close();runner=createRunner(separate,options);
   const retry=await runner.resume(project,config);assert.notEqual(retry.ticket,started.ticket);
   assert.equal(b.claim(retry.ticket).branch,branch);remote=head;
   let final;for(let i=0;i<200;i++){final=await runner.get(id);if(final.phase==='HUMAN_REQUIRED')break;if(final.phase==='BLOCKED')throw Error(final.message);await new Promise(r=>setTimeout(r,15));}
   assert.equal(final.phase,'HUMAN_REQUIRED');assert.equal(final.history[0].commit,head);assert.equal(final.history[0].contractVerified,true);
   assert.equal(calls.filter(a=>a.includes('POST')).length,1);assert.equal(await runner.getTicket(id),undefined);
   assert.equal(inspectHistoricalSource(separate).digest,inventory.digest);assert.equal(existsSync(join(separate,'runner-v68')),false);
   assert.equal(Object.hasOwn((await runs.get(id,1)).state,'reviewCandidates'),false);
  }finally{if(runner)await runner.close();rmSync(separate,{recursive:true,force:true});}
 });
 await t.test('general runner consumes asynchronous PostgreSQL state without restoring sessions or writing JSON',async()=>{
  // Use a separate imported fixture, so the existing pointer regression keeps
  // its original version-zero assumptions.
  const separate=mkdtempSync(join(tmpdir(),'acc-pg-runner-'));
  let runner;
  try{
   const x=fixture(separate),inventory=inspectHistoricalSource(separate);
   await service.run(separate,inventory.digest);
   const adapter=app.get(PostgresRunnerStore),current=app.get(CurrentProjectStateRepository),runs=app.get(CurrentExecutionStateRepository);
   const b=createActivityBridge(),calls=[],commit='e'.repeat(40);let remote=x.runner.base;
   const gh=async args=>{
    calls.push(args);const path=args[1];
    if(path.endsWith('/branches/'+x.runner.baseBranch))return {commit:{sha:x.runner.base}};
    if(path.includes('/branches/'))return {commit:{sha:remote}};
    if(path.endsWith('/actions/workflows/123'))return {path:x.runner.workflowPath,state:'active'};
    if(path.endsWith('/commits/'+commit))return {sha:commit,parents:[{sha:x.runner.base}],files:[{filename:'src/app.ts',status:'modified'}]};
    if(path.includes('/runs?'))return {workflow_runs:[{id:900,head_sha:commit,head_branch:x.runner.branch,workflow_id:123,event:'push',run_attempt:1,status:'completed',conclusion:'success'}]};
    if(path.includes('/jobs?'))return {total_count:1,jobs:[{head_sha:commit,conclusion:'success'}]};
    throw Error('Unexpected simulated GitHub call');
   };
   const options={storage:adapter,loadContext:id=>adapter.loadContext(id),projects:{get:async()=>x.project},integrations:{get:async id=>(await current.get(id)).integrations},planner:{get:async id=>(await current.get(id)).planner},gh,bridge:async d=>b.admin(d),interval:15};
   runner=createProjectRunner(separate,options);
   assert.equal((await runner.get(x.project.id)).phase,'STOPPED');
   assert.equal(await runner.getTicket(x.project.id),undefined);
   const resumed=await runner.resume(x.project,x.config);
   assert.equal(resumed.runner.phase,'WAITING_COMMIT');assert.ok(resumed.ticket);
   assert.equal((await runs.get(x.project.id,2)).state.phase,'WAITING_COMMIT');
   const {token}=b.sessionCall({action:'arm',code:resumed.ticket},2);
   const ready=b.sessionCall({action:'poll',code:token},2);b.claim(ready.ticket,2);
   remote=commit;
   let final;
   for(let i=0;i<200;i++){final=await runner.get(x.project.id);if(final.phase==='PROJECT_COMPLETED')break;if(final.phase==='BLOCKED')throw Error(final.message);await new Promise(r=>setTimeout(r,15));}
   assert.equal(final.phase,'PROJECT_COMPLETED');assert.equal(final.history[0].commit,commit);assert.equal(final.history[0].runId,'900');
   assert.equal(calls.filter(a=>a.includes('POST')).length,0);
   assert.equal(inspectHistoricalSource(separate).digest,inventory.digest);
   assert.equal(await runner.getTicket(x.project.id),undefined);
   await runner.close();runner=createProjectRunner(separate,options);
   assert.deepEqual(await runner.get(x.project.id),final);
   assert.equal(await runner.getTicket(x.project.id),undefined);
  }finally{if(runner)await runner.close();rmSync(separate,{recursive:true,force:true});}
 });
 await t.test('execution pointer preserves historical plan and rejects stale writes; recovery never restores a session',async()=>{
  const runs=app.get(CurrentExecutionStateRepository),current=app.get(CurrentProjectStateRepository);
  const projectState=await current.get(id),initial=await runs.get(id,2);
  assert.equal(initial.version,0);assert.deepEqual(initial.state,f.runner);assert.equal(await runs.get(id,1),null);
  assert.equal(initial.revisionHash,projectState.planRevisionHash);
  const at=new Date().toISOString();
  const preparing={...initial.state,executionId:randomUUID(),phase:'PREPARING',audit:[...initial.state.audit,{phase:'PREPARING',at}]};
  await assert.rejects(()=>runs.append(initial.revisionHash,preparing,0,999),/Project state changed/);
  assert.deepEqual(await runs.get(id,2),initial);
  const active=await runs.append(initial.revisionHash,preparing,0,projectState.version);
  assert.equal(active.version,1);assert.equal(active.state.phase,'PREPARING');
  const waiting={...preparing,phase:'WAITING_COMMIT',audit:[...preparing.audit,{phase:'WAITING_COMMIT',at}]};
  const stopped={...preparing,phase:'STOPPED',audit:[...preparing.audit,{phase:'STOPPED',at}]};
  // Both writes start at version 1; exactly one may commit.
  const raced=await Promise.allSettled([runs.append(initial.revisionHash,waiting,1,projectState.version),runs.append(initial.revisionHash,stopped,1)]);
  assert.equal(raced.filter(r=>r.status==='fulfilled').length,1);assert.equal(raced.filter(r=>r.status==='rejected').length,1);
  const head=await runs.get(id,2);assert.equal(head.version,2);
  await assert.rejects(()=>runs.append(initial.revisionHash,waiting,1,projectState.version),/Execution state changed/);
  const restored=await runs.markInterrupted(id,2,head.version,new Date(at));
  assert.equal(restored.state.phase,head.state.phase==='WAITING_COMMIT'?'INTERRUPTED':'STOPPED');
  assert.equal(restored.state.ticket,undefined);
  await assert.rejects(()=>runs.append(initial.revisionHash,{...restored.state,audit:[]},restored.version),/history cannot be rewritten/);
  await assert.rejects(()=>runs.append('f'.repeat(64),restored.state,restored.version),/plan revision cannot change/);
  const sql='"'+schema+'"';
  await assert.rejects(()=>db.query('INSERT INTO '+sql+'.acc_execution_current_state(project_id,engine_schema,version,snapshot_hash) VALUES($1,1,0,$2)',[id,initial.snapshotHash]),e=>e.code==='23503');
  const previous=await db.query('SELECT phase FROM '+sql+'.acc_execution_snapshots WHERE project_id=$1 AND snapshot_hash=$2',[id,initial.snapshotHash]);assert.equal(previous[0].phase,'STOPPED');
 });
 await t.test('current state uses explicit imported pointers and rejects stale configuration or approval writes',async()=>{
  const current=app.get(CurrentProjectStateRepository);
  const initial=await current.get(id);assert.deepEqual(initial.integrations,f.config);assert.deepEqual(initial.planner,f.state);assert.equal(initial.version,0);
  const store=app.get(PostgresIntegrationStore);
  const planner=app.get(PostgresPlannerStore);
  const old=await current.get(id);
  await store.configureChat(id,{url:'https://chatgpt.com/c/12345678-abcd'});
  assert.equal((await current.get(id)).version,1);
  await assert.rejects(()=>current.updatePlan(id,old.version,f.state),/state changed/);
  await assert.rejects(()=>planner.approve(f.project,f.config,{proposalHash:f.state.plan.proposalHash}),/Contexto obsoleto/);
  await assert.rejects(async()=>planner.approve(f.project,await store.get(id),{proposalHash:f.state.plan.proposalHash}),/Propuesta no revisada/);
  assert.equal((await planner.get(id)).phase,'PLAN_REVIEWED');
  const config=await store.get(id);
  const context=f.state.context;
  const gh=async args=>{
   assert.equal(args[0],'api');assert.equal(args.length,2);
   const path=args[1];
   if(path.endsWith('/commits/'+context.repository.branch))return {sha:context.repository.sha,commit:{tree:{sha:'c'.repeat(40)}}};
   if(path.endsWith('/commits/'+methodology.commit))return {sha:methodology.commit};
   if(path.includes('/git/trees/'))return {tree:[{type:'blob',path:'src/app.ts'}]};
   throw Error('Unexpected fixture call');
  };
  const pgPlanner=new PostgresPlannerStore(current,{generic:true,gh});
  const prepared=await pgPlanner.prepare(f.project,config);
  const proposal={activities:f.state.plan.activities,contextHash:prepared.context.contextHash};
  const awaiting=await pgPlanner.propose(f.project,config,proposal);
  assert.equal(awaiting.plan.proposalHash,hash(proposal));
  await assert.rejects(()=>pgPlanner.approve(f.project,config,{proposalHash:'f'.repeat(64)}),/digest distinto/);
  const approved=await pgPlanner.approve(f.project,config,{proposalHash:awaiting.plan.proposalHash});
  assert.deepEqual(await pgPlanner.get(id),approved);
  const before=await current.get(id);
  const results=await Promise.allSettled([current.updateIntegrations(id,before.version,{...config,chat:{url:'',configuredAt:new Date().toISOString()}}),current.updatePlan(id,before.version,approved)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.filter(r=>r.status==='rejected').length,1);
  assert.equal((await current.get(id)).version,before.version+1);
  assert.equal(inspectHistoricalSource(root).digest,conflicting.digest);
 });
 await t.test('Nest PostgreSQL runtime holds exclusive ownership, recovers durable states and serves the same database',async()=>{
  const separate=mkdtempSync(join(tmpdir(),'acc-runtime-'));let runtime;
  try{
   const fresh=fixture(separate),inventory=inspectHistoricalSource(separate);
   await service.run(separate,inventory.digest);
   const runs=app.get(CurrentExecutionStateRepository),current=app.get(CurrentProjectStateRepository);
   const initial=await runs.get(fresh.project.id,2),projectState=await current.get(fresh.project.id);
   const at=new Date().toISOString();
   await runs.append(initial.revisionHash,{...initial.state,phase:'PREPARING',audit:[...initial.state.audit,{phase:'PREPARING',at}]},initial.version,projectState.version);
   const calls=[],token='a'.repeat(64);
   const options={stateRoot:separate,token,database:{url,schema},runnerOptions:{bridge:async d=>{calls.push(d);return {phase:'NONE',cancelled:true};}},planningBridge:async d=>{calls.push(d);return null;}};
   runtime=await createNestControl(options);
   assert.equal((await runs.get(fresh.project.id,2)).state.phase,'INTERRUPTED');
   assert.ok(calls.some(d=>d.action==='session-stop'&&d.projectId===fresh.project.id));
   assert.equal(calls.some(d=>d.action==='start'),false);
   await assert.rejects(()=>createNestControl(options),/owns PostgreSQL/);
   await assert.rejects(()=>service.run(separate),/Import rolled back at database preflight/);
   await new Promise(r=>runtime.server.listen(0,'127.0.0.1',r));
   function request(path,method='GET',data){
    return new Promise((resolve,reject)=>{
     const body=data===undefined?undefined:JSON.stringify(data);
     const req=http.request({hostname:'127.0.0.1',port:runtime.server.address().port,path,method,headers:{Host:'127.0.0.1:3000',Authorization:'Bearer '+token,...(body?{Origin:'http://127.0.0.1:3000','Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{})}},res=>{
      let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(raw)}));
     });req.on('error',reject);req.end(body);
    });
   }
   const path='/api/projects/'+fresh.project.id;
   assert.equal((await request('/api/projects')).status,200);
   const detail=await request(path);assert.equal(detail.status,200);assert.deepEqual(detail.data,fresh.project);
   const change=await request(path+'/integrations/chat','POST',{url:'https://chatgpt.com/c/12345678-abcd'});assert.equal(change.status,200,JSON.stringify(change.data));
   assert.equal((await current.get(fresh.project.id)).integrations.chat.url,'https://chatgpt.com/c/12345678-abcd');
   assert.equal((await request(path+'/runner')).data.runner.phase,'INTERRUPTED');
   assert.equal(inspectHistoricalSource(separate).digest,inventory.digest);
   const beforeClose=calls.length;
   await runtime.app.close();
   assert.equal(runtime.server.listening,false);
   assert.ok(calls.slice(beforeClose).some(d=>d.action==='cancel'&&d.projectId===fresh.project.id),'Nest shutdown must await runtime revocation');
   const lease=await RuntimeLease.acquire(db,()=>{});await lease.release();
   runtime=undefined;
   // The raw server close path must also release ownership, and a new Nest
   // instance must be able to reacquire it without restoring an authorization.
   runtime=await createNestControl(options);
   await new Promise(r=>runtime.server.listen(0,'127.0.0.1',r));
   await runtime.app.close();runtime=undefined;
   const again=await RuntimeLease.acquire(db,()=>{});await again.release();
   assert.equal(calls.some(d=>d.action==='start'),false);
  }finally{if(runtime)await runtime.app.close();rmSync(separate,{recursive:true,force:true});}
 });
});

test('explicit PostgreSQL activation requires exact imported inventory and matching durable markers; no JSON fallback',{skip:!url&&!process.env.ACC_REQUIRE_DB_TESTS},async t=>{
 assert.ok(url,'ACC_TEST_DATABASE_URL is required');
 const root=mkdtempSync(join(tmpdir(),'acc-activate-')),schema='acc_test_'+randomUUID().replaceAll('-',''),admin=new DataSource({type:'postgres',url,synchronize:false});
 await admin.initialize();let app,runtime;
 t.after(async()=>{try{if(runtime)await runtime.app.close();if(app)await app.close();}finally{try{await admin.query('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE');}finally{await admin.destroy();rmSync(root,{recursive:true,force:true});}}});
 await admin.query('CREATE SCHEMA "'+schema+'"');
 app=await NestFactory.createApplicationContext(DatabaseModule.register(url,schema),{logger:false,abortOnError:false});
 const db=app.get(DataSource),service=app.get(HistoricalImportService);
 await db.runMigrations();
 const f=fixture(root),inventory=inspectHistoricalSource(root),marker=join(root,'postgres-activation.json'),calls=[];
 const options={stateRoot:root,database:{url,schema,requireActivation:true},runnerOptions:{bridge:async d=>{calls.push(d);return {phase:'NONE',cancelled:true};}},planningBridge:async d=>{calls.push(d);return null;}};
 await assert.rejects(()=>createNestControl(options),/activation missing/);
 await assert.rejects(()=>service.run(root,inventory.digest,true),/Historical records missing/);
 assert.equal(existsSync(marker),false);
 await service.run(root,inventory.digest);
 const diag=await service.run(root,undefined,true);assert.equal(diag.mode,'activation-diagnostic');assert.equal(existsSync(marker),false);
 await assert.rejects(()=>service.run(root,'f'.repeat(64),true),/Source digest differs/);
 const activated=await service.run(root,inventory.digest,true);assert.equal(activated.mode,'activate');
 const saved=readFileSync(marker,'utf8');assert.deepEqual(JSON.parse(saved),activated.activation);
 assert.equal((await service.run(root,inventory.digest,true)).activation.activationId,activated.activation.activationId);
 await assert.rejects(()=>service.run(root),/already activated/);
 await assert.rejects(()=>createNestControl({stateRoot:root}),/JSON runtime disabled/);
 writeFileSync(marker,JSON.stringify({...activated.activation,activationId:randomUUID()}));
 await assert.rejects(()=>createNestControl(options),/activation missing or does not match/);
 writeFileSync(marker,saved);
 runtime=await createNestControl(options);assert.equal(calls.some(d=>d.action==='start'),false);
 await runtime.app.close();runtime=undefined;
 assert.equal(inspectHistoricalSource(root).digest,inventory.digest);
 await db.undoLastMigration(); // Empty operational knowledge.
 await db.undoLastMigration(); // Empty activity log.
 await db.undoLastMigration(); // Empty v8.1 launch tables only.
 await assert.rejects(()=>db.undoLastMigration(),/cannot be rolled back/);
});
