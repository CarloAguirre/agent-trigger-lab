import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DataSource} from 'typeorm';
import {NestFactory} from '@nestjs/core';
import {DatabaseModule} from '../apps/api/dist/nest/database/database.module.js';
import {ProjectSnapshotRepository} from '../apps/api/dist/nest/modules/projects/repositories/project-snapshot.repository.js';
import {IntegrationSnapshotRepository} from '../apps/api/dist/nest/modules/integrations/repositories/integration-snapshot.repository.js';
import {PlanSnapshotRepository} from '../apps/api/dist/nest/modules/planning/repositories/plan-snapshot.repository.js';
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
 assert.equal((await db.runMigrations()).length,2);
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
 await db.undoLastMigration();
 assert.deepEqual(await projects.get(p.id),p);
 assert.equal((await db.runMigrations()).length,1);
 assert.equal(await plans.get(p.id,saved.revisionHash),null);
});
