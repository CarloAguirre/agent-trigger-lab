import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DataSource} from 'typeorm';
import {NestFactory} from '@nestjs/core';
import {DatabaseModule} from '../apps/api/dist/nest/database/database.module.js';
import {HistoricalImportService} from '../apps/api/dist/nest/database/historical-import.service.js';
import {inspectHistoricalSource} from '../apps/api/dist/nest/database/historical-source.js';
import {ProjectSnapshotRepository} from '../apps/api/dist/nest/modules/projects/repositories/project-snapshot.repository.js';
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
 const dry=await service.run(root);assert.equal(dry.mode,'diagnostic');assert.equal(dry.digest,before.digest);assert.equal(dry.records.execution.inserted,1);assert.equal(await projects.get(id),null);assert.equal(existsSync(join(root,'migration-backups')),false);
 await assert.rejects(()=>service.run(root,'f'.repeat(64)),/Source digest differs/);
 const imported=await service.run(root,dry.digest);assert.equal(imported.mode,'apply');assert.deepEqual(await projects.get(id),f.project);
 for(const source of before.files)assert.deepEqual(readFileSync(join(imported.backup,source.store,source.id+'.json')),source.bytes);
 assert.equal(inspectHistoricalSource(root).digest,before.digest);
 const again=await service.run(root,dry.digest);for(const r of Object.values(again.records))assert.deepEqual(r,{inserted:0,unchanged:1});
 // Another project plus a conflicting existing integration: all staged inserts
 // must roll back, independent of UUID ordering.
 const second=fixture(root);
 f.put('integrations-v65',{...f.config,pstack:{...f.config.pstack,ref:'main'}});
 const conflicting=inspectHistoricalSource(root);
 await assert.rejects(()=>service.run(root,conflicting.digest),/Import rolled back at integration/);
 assert.equal(await projects.get(second.project.id),null);
 assert.deepEqual(await projects.get(id),f.project);
 assert.equal(inspectHistoricalSource(root).digest,conflicting.digest);
});
