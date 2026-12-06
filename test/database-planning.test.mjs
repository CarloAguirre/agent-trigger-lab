import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DataSource} from 'typeorm';
import {NestFactory} from '@nestjs/core';
import {DatabaseModule} from '../apps/api/dist/database/database.module.js';
import {ProjectSnapshotRepository} from '../apps/api/dist/modules/projects/repositories/project-snapshot.repository.js';
import {IntegrationSnapshotRepository} from '../apps/api/dist/modules/integrations/repositories/integration-snapshot.repository.js';
import {PlanSnapshotRepository} from '../apps/api/dist/modules/planning/repositories/plan-snapshot.repository.js';
import {ExecutionSnapshotRepository} from '../apps/api/dist/modules/orchestration/repositories/execution-snapshot.repository.js';
import {createProjects,parseEDT} from '../apps/api/src/project-workspace.mjs';
import {createIntegrations} from '../apps/api/src/integrations.mjs';
import {createPlanner,methodology} from '../apps/api/src/planner.mjs';

const url=process.env.ACC_TEST_DATABASE_URL;
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
test('PostgreSQL preserves integration snapshots, historical proposal hashes, approvals and scoped dependency relations',{skip:!url&&!process.env.ACC_REQUIRE_DB_TESTS},async t=>{
 assert.ok(url,'ACC_TEST_DATABASE_URL is required');
 const schema='acc_test_'+randomUUID().replaceAll('-',''),admin=new DataSource({type:'postgres',url,synchronize:false});
 await admin.initialize();
 let app,root;
 t.after(async()=>{try{if(app)await app.close();}finally{try{await admin.query('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE');}finally{await admin.destroy();if(root)rmSync(root,{recursive:true,force:true});}}});
 await admin.query('CREATE SCHEMA "'+schema+'"');
 app=await NestFactory.createApplicationContext(DatabaseModule.register(url,schema),{logger:false,abortOnError:false});
 const db=app.get(DataSource),projects=app.get(ProjectSnapshotRepository),integrations=app.get(IntegrationSnapshotRepository),plans=app.get(PlanSnapshotRepository);
 assert.equal((await db.runMigrations()).length,8);
 root=mkdtempSync(join(tmpdir(),'acc-plan-db-'));
 const digest='a'.repeat(64);
 const parsed=parseEDT({EDT_Detalle:[
 ['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Dev','QA','HH base','Descripción específica'],
 ['T01','A','Dev','M','S','Implementar','EDT','Dev','Desarrollo',5,0,5,'Código'],
 ['T02','A','QA','M','S','Revisar','EDT','QA','Calidad',0,2,2,'Aceptación humana'],
 ]},digest);
 const store=createProjects(root),p=store.save({name:'Planning test',filename:'fixture.xlsx',digest,parsed}),other=store.save({name:'Other',filename:'fixture.xlsx',digest,parsed});
 await projects.saveSnapshot(p);await projects.saveSnapshot(other);
 const repo='Example/app',branch='develop',sha='b'.repeat(40),workflow={id:123,name:'CI',path:'.github/workflows/ci.yml',state:'active'};
 const gh=async args=>{
  assert.equal(args[0],'api');assert.equal(args.length,2);
  const path=args[1];
  if(path==='user')return {login:'fixture'};
  if(path==='repos/'+repo)return {full_name:repo,default_branch:branch,permissions:{pull:true,push:true}};
  if(path==='repos/'+repo+'/branches?per_page=100')return [{name:branch,commit:{sha}}];
  if(path==='repos/'+repo+'/actions/workflows?per_page=100')return {workflows:[workflow]};
  if(path==='repos/'+repo+'/commits/'+branch)return {sha,commit:{tree:{sha:'c'.repeat(40)}}};
  if(path==='repos/'+methodology.repository+'/commits/'+methodology.commit)return {sha:methodology.commit};
  if(path.startsWith('repos/'+repo+'/git/trees/'))return {tree:[{type:'blob',path:'src/app.ts'}]};
  throw Error('Unexpected fixture call '+path);
 };
 const legacy=createIntegrations(root,{gh});
 await legacy.configureGithub(p.id,{repository:repo,branch,workflowId:123});
 legacy.configurePstack(p.id,{repository:methodology.repository,ref:methodology.commit});
 legacy.configureChat(p.id,{url:'https://chatgpt.com/c/12345678-abcd'});
 const config=legacy.get(p.id);
 assert.equal(await integrations.get(p.id),null);
 assert.deepEqual((await Promise.all([integrations.saveSnapshot(p.id,config),integrations.saveSnapshot(p.id,config)])).sort(),['inserted','unchanged']);
 assert.deepEqual(await integrations.get(p.id),config);
 await assert.rejects(()=>integrations.saveSnapshot(p.id,{...config,chat:{...config.chat,url:''}}),/no overwrite/);
 await assert.rejects(()=>integrations.saveSnapshot(other.id,{...config,github:{...config.github,token:'not allowed'}}),/Invalid GitHub/);
 assert.equal(await integrations.get(other.id),null);
 const planner=createPlanner(root,{gh,generic:true}),context=await planner.prepare(p,config);
 const prepared=await plans.saveSnapshot(p.id,context);
 assert.deepEqual(await plans.get(p.id,prepared.revisionHash),context);
 const [first,second]=p.activities;
 // Reverse the input order intentionally: the hash cannot be reconstructed from topological rows.
 const proposal={activities:[
 {id:second.id,mode:'EXTERNAL',objective:'Review',dependencies:[first.id],acceptance:['Review accepted'],validation:'Manual',blockers:[],principles:['prove-it-works'],paths:[]},
 {id:first.id,mode:'AGENT',objective:'Implement',dependencies:[],acceptance:['CI green'],validation:'npm test',blockers:[],principles:['prove-it-works'],paths:['src/app.ts']},
 ],contextHash:context.context.contextHash};
 const awaiting=planner.propose(p,config,proposal);
 assert.equal(awaiting.plan.proposalHash,hash(proposal));
 assert.notEqual(hash({contextHash:proposal.contextHash,activities:awaiting.plan.activities}),awaiting.plan.proposalHash);
 const proposed=await plans.saveSnapshot(p.id,awaiting);
 const approved=planner.approve(p,config,{proposalHash:awaiting.plan.proposalHash});
 const saved=await plans.saveSnapshot(p.id,approved);
 assert.notEqual(proposed.revisionHash,saved.revisionHash);
 assert.equal(saved.outcome,'inserted');
 assert.deepEqual(await plans.saveSnapshot(p.id,approved),{revisionHash:saved.revisionHash,outcome:'unchanged'});
 assert.equal(JSON.stringify(await plans.get(p.id,saved.revisionHash)),JSON.stringify(approved));
 assert.equal((await plans.get(p.id,proposed.revisionHash)).phase,'AWAITING_REVIEW');
 assert.equal(await plans.get(other.id,saved.revisionHash),null);
 await assert.rejects(()=>plans.saveSnapshot(other.id,approved),/Invalid planner snapshot/);
 const corrupted=structuredClone(approved);corrupted.context.repository.sha='f'.repeat(40);
 await assert.rejects(()=>plans.saveSnapshot(p.id,corrupted),/Invalid context hash/);
 const cycle=structuredClone(approved);cycle.plan.activities[0].dependencies=[second.id];
 await assert.rejects(()=>plans.saveSnapshot(p.id,cycle),/cíclicas/);
 const s='"'+schema+'"';
 const edges=await db.query('SELECT activity_id,depends_on_id FROM '+s+'.acc_activity_dependencies WHERE project_id=$1 AND revision_hash=$2',[p.id,saved.revisionHash]);
 assert.deepEqual(edges,[{activity_id:second.id,depends_on_id:first.id}]);
 await assert.rejects(()=>db.query('INSERT INTO '+s+'.acc_activity_dependencies(project_id,revision_hash,activity_id,depends_on_id,position) VALUES($1,$2,$3,$4,1)',[p.id,saved.revisionHash,first.id,'missing']),e=>e.code==='23503');
 const counts=await db.query('SELECT count(*)::int AS count FROM '+s+'.acc_plan_revisions');assert.equal(counts[0].count,3);
 await t.test('execution snapshots retain CI repair and human evidence without session restoration',async()=>{
  const executions=app.get(ExecutionSnapshotRepository),at=new Date().toISOString();
  const fail={activityId:first.id,commit:'d'.repeat(40),runId:'100',conclusion:'failure',at};
  const pass={activityId:first.id,wbs:first.wbs,title:first.title,base:fail.commit,commit:'e'.repeat(40),runId:'101',conclusion:'success',scopeVerified:true,repairOf:fail};
  const human={activityId:second.id,wbs:second.wbs,title:second.title,conclusion:'human_accepted',evidence:'Manual QA reviewed',at};
  const record={schema:2,projectId:p.id,executionId:randomUUID(),repository:repo,baseBranch:branch,base:sha,branch:'experiment/project-'+p.id,workflowId:123,workflowPath:workflow.path,proposalHash:approved.plan.proposalHash,phase:'PROJECT_COMPLETED',activityId:first.id,activityBase:fail.commit,commit:pass.commit,runId:pass.runId,conclusion:'success',lastCommit:pass.commit,history:[pass,human],resolutions:[],repairAttempts:[fail],audit:[{phase:'PREPARING',at},{phase:'WAITING_CI',at},{phase:'CI_FAILED',at},{phase:'HUMAN_REQUIRED',at},{phase:'PROJECT_COMPLETED',at}]};
  const snapshots=await Promise.all([executions.saveSnapshot(saved.revisionHash,record),executions.saveSnapshot(saved.revisionHash,record)]);
  assert.deepEqual(snapshots.map(x=>x.outcome).sort(),['inserted','unchanged']);
  const key=snapshots[0].snapshotHash;
  assert.equal(JSON.stringify((await executions.get(p.id,key)).state),JSON.stringify(record));
  assert.equal(await executions.get(other.id,key),null);
  await assert.rejects(()=>executions.saveSnapshot(proposed.revisionHash,record),/historical plan/);
  await assert.rejects(()=>executions.saveSnapshot(saved.revisionHash,{...record,ticket:'not persisted'}),/authorization fields/);
  await assert.rejects(()=>executions.saveSnapshot(saved.revisionHash,{...record,history:[{...pass,activityId:'missing'},human]}),/Unknown execution activity/);
  const ciRows=await db.query('SELECT origin,run_id,conclusion FROM '+s+'.acc_verification_runs WHERE snapshot_hash=$1 ORDER BY origin',[key]);
  assert.deepEqual(ciRows,[{origin:'current',run_id:'101',conclusion:'success'},{origin:'history',run_id:'101',conclusion:'success'},{origin:'repair',run_id:'100',conclusion:'failure'}]);
  assert.deepEqual(await db.query('SELECT kind,evidence FROM '+s+'.acc_human_checkpoints WHERE snapshot_hash=$1',[key]),[{kind:'acceptance',evidence:'Manual QA reviewed'}]);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM '+s+'.acc_execution_audit_events WHERE snapshot_hash=$1',[key]))[0].count,5);
  // Observed commit is not a successful verification until CI is confirmed.
  const pending={...record,phase:'WAITING_CI',commit:'f'.repeat(40),runId:null,conclusion:null,history:[],repairAttempts:[],audit:[{phase:'WAITING_CI',at}]};
  const observed=await executions.saveSnapshot(saved.revisionHash,pending);
  assert.deepEqual(await db.query('SELECT run_id,conclusion FROM '+s+'.acc_verification_runs WHERE snapshot_hash=$1',[observed.snapshotHash]),[{run_id:null,conclusion:null}]);
  assert.equal((await executions.get(p.id,observed.snapshotHash)).state.phase,'WAITING_CI');
  await assert.rejects(()=>db.query('DELETE FROM '+s+'.acc_plan_revisions WHERE project_id=$1 AND revision_hash=$2',[p.id,saved.revisionHash]),e=>e.code==='23503');
  await db.query('UPDATE '+s+'.acc_verification_runs SET conclusion=$1 WHERE snapshot_hash=$2 AND origin=$3',['failure',key,'history']);
  await assert.rejects(()=>executions.get(p.id,key),/projection mismatch/);
 });
 await db.undoLastMigration();
 await db.undoLastMigration();
 await db.undoLastMigration();
 await db.undoLastMigration();
 await db.undoLastMigration();
 await db.undoLastMigration();
 assert.deepEqual(await plans.get(p.id,saved.revisionHash),approved);
 await db.undoLastMigration();
 assert.deepEqual(await projects.get(p.id),p);
 assert.equal((await db.runMigrations()).length,7);
 assert.equal(await plans.get(p.id,saved.revisionHash),null);
});
