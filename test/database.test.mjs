import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {xlsxFixture} from '../fixtures/xlsx-workbook.mjs';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DataSource} from 'typeorm';
import {NestFactory} from '@nestjs/core';
import {databaseOptions} from '../apps/api/dist/database/database.options.js';
import {DatabaseModule} from '../apps/api/dist/database/database.module.js';
import {ProjectEntity} from '../apps/api/dist/modules/projects/entities/project.entity.js';
import {ProjectSnapshotRepository} from '../apps/api/dist/modules/projects/repositories/project-snapshot.repository.js';
import {PostgresProjectStore} from '../apps/api/dist/modules/projects/repositories/postgres-project.store.js';
import {ProjectsService} from '../apps/api/dist/modules/projects/projects.service.js';
import {createProjects,parseEDT,summarize} from '../apps/api/src/project-workspace.mjs';

test('TypeORM options disable schema synchronization and destructive startup',()=>{
 const options=databaseOptions('postgresql://acc:fixture@127.0.0.1:5456/acc');
 assert.equal(options.synchronize,false);assert.equal(options.dropSchema,false);assert.equal(options.migrationsRun,false);
 assert.equal(options.entities.length,18);assert.equal(options.migrations.length,9);
 for(const url of [undefined,'https://example.com/db','postgresql://localhost','not a URL'])assert.throws(()=>databaseOptions(url));
 assert.throws(()=>databaseOptions(options.url,'invalid"; DROP TABLE x;--'));
});

test('TypeORM uses explicit unique class registrations and rejects implicit missing WHERE values',()=>{
 const options=databaseOptions('postgresql://acc:fixture@127.0.0.1:5456/acc');
 for(const entries of [options.entities,options.migrations]){
  assert.ok(Array.isArray(entries));
  assert.ok(entries.every(entry=>typeof entry==='function'));
  assert.equal(new Set(entries).size,entries.length);
 }
 assert.deepEqual(options.invalidWhereValuesBehavior,{null:'throw',undefined:'throw'});
 assert.equal(options.migrationsTransactionMode,'all');
});

const url=process.env.ACC_TEST_DATABASE_URL;
test('PostgreSQL migrations and Nest repository preserve immutable EDT snapshots and relational integrity',{skip:!url&&!process.env.ACC_REQUIRE_DB_TESTS},async t=>{
 assert.ok(url,'ACC_TEST_DATABASE_URL is required for database integration tests');
 const schema='acc_test_'+randomUUID().replaceAll('-','');
 const admin=new DataSource({type:'postgres',url,synchronize:false,logging:false});
 await admin.initialize();
 let app,root;
 t.after(async()=>{
  try{if(app)await app.close();}finally{
   try{await admin.query('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE');}finally{await admin.destroy();if(root)rmSync(root,{recursive:true,force:true});}
  }
 });
 await admin.query('CREATE SCHEMA "'+schema+'"');
 app=await NestFactory.createApplicationContext(DatabaseModule.register(url,schema),{logger:false,abortOnError:false});
 const db=app.get(DataSource),repo=app.get(ProjectSnapshotRepository);
 assert.equal(await db.showMigrations(),true);
 assert.equal((await db.runMigrations()).length,9);assert.equal(await db.showMigrations(),false);
 assert.equal((await db.runMigrations()).length,0);
 root=mkdtempSync(join(tmpdir(),'acc-db-'));
 const digest='a'.repeat(64);
 const parsed=parseEDT({EDT_Detalle:[
  ['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Desarrollador','QA','HH base','Descripción específica'],
  ['T01','Z','Construcción','M','S','Implementar','EDT','Desarrollador','Desarrollo',5.125,0,5.125,'Descripción'],
  ['T01','A','Validación','M','S','Revisar','EDT','QA','Calidad',0,2,2,'Aceptación humana'],
 ],Tramos:[['Tramo','Semana inicio','Semana fin','Sección del proyecto','Entregable / alcance'],['Z',1,2,'Construcción','Código']],
 Supuestos:[['Tipo','Origen','Criterio / condición'],['Técnico','EDT','Conservar alcance']],
 Roadmap_Semanal:[['Semana','Desarrollo','Fases activas'],['1',5.125,'Construcción']]},digest);
 const store=createProjects(root);
 const p=store.save({name:'Proyecto de prueba',filename:'sample.xlsx',digest,parsed});
 const other=store.save({name:'Segundo proyecto',filename:'sample.xlsx',digest,parsed});
 assert.equal(await repo.get(p.id),null);
 assert.deepEqual((await Promise.all([repo.saveSnapshot(p),repo.saveSnapshot(p)])).sort(),['inserted','unchanged']);
 assert.deepEqual(await repo.get(p.id),p);
 assert.equal(await repo.saveSnapshot(other),'inserted');
 assert.deepEqual(await repo.get(other.id),other);
 // Exercise the actual configured repository against a populated PostgreSQL schema.
 const projects=db.getRepository(ProjectEntity);
 for(const missing of [null,undefined]){
  await assert.rejects(()=>projects.findBy({id:missing}),/null|undefined/i);
 }
 assert.equal((await projects.findBy({id:p.id})).length,1);
 assert.equal(await projects.count(),2);
 assert.equal(p.activities[0].id,other.activities[0].id);assert.equal(p.activities[0].wbs,p.activities[1].wbs);
 await assert.rejects(()=>repo.saveSnapshot({...p,name:'Changed'}),/no overwrite/);
 const invalid={...p,id:randomUUID(),activities:p.activities.map((a,i)=>i?{...a,stage:'unknown'}:a)};
 await assert.rejects(()=>repo.saveSnapshot(invalid));
 assert.equal(await repo.get(invalid.id),null);
 await assert.rejects(()=>db.query('DELETE FROM "'+schema+'".acc_projects WHERE id=$1',[p.id]),e=>e.code==='23503');
 assert.deepEqual(await repo.get(p.id),p);
 const rows=await db.query('SELECT count(*)::int AS count FROM "'+schema+'".acc_edt_activities');
 assert.equal(rows[0].count,4);
 await t.test('async PostgreSQL project port serves existing snapshots and imports real XLSX without JSON writes',async()=>{
  const pg=app.get(PostgresProjectStore),service=new ProjectsService(pg);
  const listed=await service.list();
  assert.deepEqual(new Map(listed.projects.map(p=>[p.id,p])),new Map([p,other].map(p=>[p.id,summarize(p)])));
  assert.deepEqual(await service.get(p.id),p);
  await assert.rejects(()=>service.get(randomUUID()),e=>e.getStatus()===400);
  await assert.rejects(()=>service.get('invalid'),e=>e.getStatus()===400);
  const workbook=await xlsxFixture({EDT_Detalle:[
   ['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Desarrollador Fullstack','HH base','Descripción específica'],
   ['T01','A','Dev','M','S','Implementar','EDT','Desarrollador Fullstack','Desarrollo',5,5,'Demo']
  ]});
  const data={name:'PostgreSQL project',filename:'demo.xlsx',base64:workbook.toString('base64')};
  await assert.rejects(()=>service.importWorkbook({...data,base64:'eA=='}),e=>e.getStatus()===400);
  assert.equal((await service.list()).projects.length,2);
  const created=await service.importWorkbook(data);
  assert.equal(created.project.metrics.hours,5);
  assert.equal((await service.get(created.project.id)).activities[0].wbs,'T01');
  assert.equal((await service.list()).projects.length,3);
  assert.equal(store.list().length,2);
  // A failed DB write must be sanitized, not fall back to a file store.
  const original=repo.saveSnapshotInTransaction.bind(repo);
  repo.saveSnapshotInTransaction=async()=>{throw Error('private fixture SQL value');};
  try{
   await assert.rejects(()=>service.importWorkbook(data),e=>e.getStatus()===400&&!JSON.stringify(e.getResponse()).includes('private fixture'));
  }finally{repo.saveSnapshotInTransaction=original;}
  assert.equal((await service.list()).projects.length,3);assert.equal(store.list().length,2);
 });
 // Roll back only the random test schema, never the configured public schema.
 await db.undoLastMigration();
 await db.undoLastMigration();
 await db.undoLastMigration();await db.undoLastMigration();await db.undoLastMigration();await db.undoLastMigration();await db.undoLastMigration();await db.undoLastMigration();await db.undoLastMigration();assert.equal(await db.showMigrations(),true);
 assert.equal((await db.runMigrations()).length,9);
 assert.equal(await repo.get(p.id),null);
});
