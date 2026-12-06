import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DataSource} from 'typeorm';
import {NestFactory} from '@nestjs/core';
import {DatabaseModule} from '../apps/api/dist/database/database.module.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProjects,parseEDT} from '../apps/api/src/project-workspace.mjs';
import {ProjectSnapshotRepository} from '../apps/api/dist/modules/projects/repositories/project-snapshot.repository.js';
import {PlanSnapshotRepository} from '../apps/api/dist/modules/planning/repositories/plan-snapshot.repository.js';
import {CurrentProjectStateRepository} from '../apps/api/dist/modules/projects/repositories/current-project-state.repository.js';
import {UnifiedLaunchEventEntity} from '../apps/api/dist/modules/orchestration/entities/unified-launch.entity.js';
import {CurrentExecutionStateRepository} from '../apps/api/dist/modules/orchestration/repositories/current-execution-state.repository.js';
import {PostgresUnifiedLaunchStore} from '../apps/api/dist/modules/orchestration/repositories/postgres-unified-launch.store.js';
import {createUnifiedLaunchLifecycle} from '../apps/api/dist/modules/orchestration/services/unified-launch-lifecycle.js';
import {hash,methodology} from '@agent/contracts/planning';
const url=process.env.ACC_TEST_DATABASE_URL;
test('PostgreSQL unified launch stores only credential digests, serializes claims and retains transition evidence',{skip:!url&&!process.env.ACC_REQUIRE_DB_TESTS},async t=>{
 assert.ok(url,'ACC_TEST_DATABASE_URL is required');
 const schema='acc_test_'+randomUUID().replaceAll('-',''),admin=new DataSource({type:'postgres',url,synchronize:false});await admin.initialize();
 let app;t.after(async()=>{try{if(app)await app.close()}finally{try{await admin.query('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE')}finally{await admin.destroy()}}});
 await admin.query('CREATE SCHEMA "'+schema+'"');
 app=await NestFactory.createApplicationContext(DatabaseModule.register(url,schema),{logger:false,abortOnError:false});
 const db=app.get(DataSource),store=app.get(PostgresUnifiedLaunchStore);
 assert.equal((await db.runMigrations()).length,8);
 const root=mkdtempSync(join(tmpdir(),'acc-unified-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const projectStore=createProjects(root),projects=app.get(ProjectSnapshotRepository),plans=app.get(PlanSnapshotRepository),current=app.get(CurrentProjectStateRepository);
 const digest='a'.repeat(64),parsed=parseEDT({EDT_Detalle:[
 ['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Dev','HH base','Descripción específica'],
 ['T01','A','Dev','M','S','Implementar','EDT','Dev','Desarrollo',5,5,'Synthetic']
 ]},digest);
 const project=projectStore.save({name:'Synthetic',filename:'fixture.xlsx',digest,parsed}),otherProject=projectStore.save({name:'Other',filename:'fixture.xlsx',digest,parsed});
 const id=project.id,other=otherProject.id;
 for(const item of [project,otherProject]){
  await projects.saveSnapshot(item);
  await db.transaction(m=>current.initializeInTransaction(m,item.id,{},null));
 }
 const activities=project.activities.map(a=>({id:a.id,wbs:a.wbs,row:a.row,title:a.title,role:a.role,scope:a.scope,stage:a.stage,description:a.description})),activityId=activities[0].id;
 const snapshot={schema:2,projectId:id,projectName:'Synthetic',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['src/a.ts']},methodology,activities,assumptions:project.assumptions,stages:project.stages};
 const context={...snapshot,contextHash:hash(snapshot)},scope={files:[],directories:['src'],maxAgentActivities:1};
 const proposal={contextHash:context.contextHash,activities:[{id:activityId,mode:'AGENT',objective:'Work',dependencies:[],acceptance:['Observed behavior'],validation:'CI',blockers:[],principles:['prove-it-works'],paths:['src/a.ts']}]};
 const service=createUnifiedLaunchLifecycle(store,()=>1000);
 const second={...snapshot,projectId:other,projectName:otherProject.name};
 const prepare=c=>({phase:'CONTEXT_READY',context:c,pstackRef:methodology.commit,createdAt:new Date(1000).toISOString()});
 const starts=await Promise.allSettled([service.issue(prepare(context),scope,0),service.issue(prepare({...second,contextHash:hash(second)}),scope,0)]);
 assert.equal(starts.filter(r=>r.status==='fulfilled').length,1);
 const issued=starts.find(r=>r.status==='fulfilled').value,launch=issued.status.launchId;
 const bound=issued.status.projectId===id?context:{...second,contextHash:hash(second)};
 const plan={...proposal,contextHash:bound.contextHash};
 const claims=await Promise.allSettled([service.link(launch,issued.bootstrap),service.link(launch,issued.bootstrap)]);
 assert.equal(claims.filter(r=>r.status==='fulfilled').length,1);
 const {session}=claims.find(r=>r.status==='fulfilled').value;
 const persisted=await store.read(launch);assert.ok(!JSON.stringify(persisted).includes(session));assert.equal(persisted.bootstrapDigest,null);
 await assert.rejects(()=>store.compareAndSet(launch,persisted.version,{...persisted,version:persisted.version+1,grant:{...persisted.grant,repository:'Other/repo'},phase:'STOPPED',sessionDigest:null}),/Invalid launch transition/);
 assert.deepEqual((await service.planningContext(launch,session)).context,bound);
 const decision=await service.registerPlan(launch,session,plan);
 const stagedRecord=await store.read(launch),staged=await plans.get(bound.projectId,stagedRecord.planRevisionHash);
 assert.equal(staged.phase,'AWAITING_REVIEW');assert.equal(staged.plan.proposalHash,decision.plan.proposalHash);
 assert.equal((await current.get(bound.projectId)).planner,null);
 await assert.rejects(()=>store.promoteForExecution(launch,stagedRecord.version,decision.plan.proposalHash,1000),/Execution not authorized/);
 await service.markRunning(launch,decision.plan.proposalHash);
 await service.pause(launch,session);
 await service.resume(launch,session);
 await service.stop(launch);
 assert.equal((await store.read(launch)).sessionDigest,null);
 assert.deepEqual((await db.manager.find(UnifiedLaunchEventEntity,{where:{launchId:launch},order:{version:'ASC'}})).map(e=>e.phase),['WAITING_LINK','LINKED','PLAN_VALIDATED','RUNNING','PAUSED','PLAN_VALIDATED','STOPPED']);
 await assert.rejects(()=>service.panelStatus(launch,session));
 const next=await service.issue(prepare(context),scope,0);assert.notEqual(next.status.launchId,launch);
 const secondSession=await service.link(next.status.launchId,next.bootstrap);
 const linkedRecord=await store.read(next.status.launchId);
 await assert.rejects(()=>store.compareAndSet(next.status.launchId,linkedRecord.version,{...linkedRecord,version:linkedRecord.version+1,phase:'STOPPED',sessionDigest:null,decision:{proposalHash:hash(proposal),agentActivityIds:[activityId],humanActivityIds:[]}}),/Invalid launch plan reference|Invalid launch transition/);
 assert.equal(await store.revokeActive(),1);
 assert.equal(await store.revokeActive(),0);
 assert.equal((await service.get(next.status.launchId)).phase,'STOPPED');
 await assert.rejects(()=>service.panelStatus(next.status.launchId,secondSession.session));
 // Configuration change under a previously issued authorization must reject
 // both linking and proposal staging; terminal revocation remains available.
 await assert.rejects(()=>service.issue(prepare(context),scope,99),/Project state changed/);
 const before=await current.get(id),stale=await service.issue(prepare(context),scope,before.version);
 await current.updateIntegrations(id,before.version,before.integrations);
 await assert.rejects(()=>service.link(stale.status.launchId,stale.bootstrap),/Project state changed/);
 await service.stop(stale.status.launchId);
 const freshVersion=(await current.get(id)).version,fresh=await service.issue(prepare(context),scope,freshVersion);
 const freshSession=await service.link(fresh.status.launchId,fresh.bootstrap);
 await current.updateIntegrations(id,freshVersion,before.integrations);
 await assert.rejects(()=>service.registerPlan(fresh.status.launchId,freshSession.session,proposal),/Project state changed/);
 await service.stop(fresh.status.launchId);
 // A rejected/abandoned v7 context is retained, not treated as a plan.
 const saved=await current.updatePlan(id,(await current.get(id)).version,prepare(context));
 const retried=await service.issue(prepare(context),scope,saved.version);
 const retrySession=await service.link(retried.status.launchId,retried.bootstrap);
 await service.registerPlan(retried.status.launchId,retrySession.session,proposal);
 assert.equal((await current.get(id)).planRevisionHash,saved.planRevisionHash);
 assert.equal((await current.get(id)).planner.phase,'CONTEXT_READY');
 await service.stop(retried.status.launchId);
 const stagedRetry=await store.read(retried.status.launchId);
 // A preview cannot be upgraded even through the generic transition adapter.
 await assert.rejects(()=>store.compareAndSet(retried.status.launchId,stagedRetry.version,{...stagedRetry,version:stagedRetry.version+1,executionAuthorized:true}),/Invalid launch transition/);
 const awaiting=await plans.get(id,stagedRetry.planRevisionHash);
 const reviewed=await current.updatePlan(id,saved.version,awaiting);
 await assert.rejects(()=>service.issue(prepare(context),scope,reviewed.version),/already has a plan/);
 // Only a newly issued execution-authorized grant may promote a plan.
 // Use the other project, which has no registered current plan.
 const targetContext={...second,contextHash:hash(second)},targetProposal={...proposal,contextHash:targetContext.contextHash};
 const targetVersion=(await current.get(other)).version;
 const execution=await service.issue(prepare(targetContext),scope,targetVersion,true),eid=execution.status.launchId;
 const linked=await service.link(eid,execution.bootstrap);
 const validated=await service.registerPlan(eid,linked.session,targetProposal);
 const prior=await store.read(eid);
 assert.equal(prior.executionAuthorized,true);
 await assert.rejects(()=>store.promoteForExecution(eid,prior.version,'c'.repeat(64),1000),/Execution not authorized/);
 const attempts=await Promise.allSettled([store.promoteForExecution(eid,prior.version,validated.plan.proposalHash,1000),store.promoteForExecution(eid,prior.version,validated.plan.proposalHash,1000)]);
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
 const revision=attempts.find(x=>x.status==='fulfilled').value;
 const promoted=await store.read(eid),pointer=await current.get(other);
 assert.equal(promoted.promotedRevisionHash,revision);
 assert.equal(promoted.phase,'PLAN_VALIDATED'); // promotion is not dispatch
 assert.equal(pointer.planRevisionHash,revision);
 assert.equal(pointer.version,targetVersion+1);
 assert.equal(pointer.planner.phase,'PLAN_REVIEWED');
 assert.equal(pointer.planner.plan.proposalHash,validated.plan.proposalHash);
 assert.equal((await plans.get(other,prior.planRevisionHash)).phase,'AWAITING_REVIEW');
 await assert.rejects(()=>store.promoteForExecution(eid,promoted.version,validated.plan.proposalHash,1000),/Execution not authorized/);
 await service.stop(eid);
 const stopped=await store.read(eid);
 await assert.rejects(()=>store.promoteForExecution(eid,stopped.version,validated.plan.proposalHash,1000),/Execution not authorized/);
 // Recover only a real persisted interrupted runner, never a plan alone.
 await assert.rejects(()=>service.issueRecovery(stopped,pointer.planner,pointer.version),/Runner not recoverable/);
 const executions=app.get(CurrentExecutionStateRepository);
 const initial={schema:2,projectId:other,executionId:randomUUID(),repository:stopped.grant.repository,baseBranch:stopped.grant.baseBranch,base:stopped.grant.baseSha,branch:stopped.grant.developmentBranch,workflowId:stopped.grant.workflowId,workflowPath:stopped.grant.workflowPath,proposalHash:stopped.decision.proposalHash,phase:'PREPARING',history:[],resolutions:[],audit:[{phase:'PREPARING',at:new Date(1000).toISOString()}]};
 const stored=await executions.append(revision,initial,null,pointer.version);
 await executions.markInterrupted(other,2,stored.version,new Date(1001));
 assert.equal((await store.recoverySource(other,revision)).grant.id,eid);
 const recoveries=await Promise.allSettled([service.issueRecovery(stopped,pointer.planner,pointer.version),service.issueRecovery(stopped,pointer.planner,pointer.version)]);
 assert.equal(recoveries.filter(x=>x.status==='fulfilled').length,1);
 const recovery=recoveries.find(x=>x.status==='fulfilled').value,rid=recovery.status.launchId;
 assert.notEqual(rid,eid);assert.equal(recovery.status.proposalHash,stopped.decision.proposalHash);
 const restored=await service.link(rid,recovery.bootstrap);
 assert.equal(restored.status.phase,'PLAN_VALIDATED');
 assert.equal((await service.planningContext(rid,restored.session)).context.contextHash,targetContext.contextHash);
 await assert.rejects(()=>service.registerPlan(rid,restored.session,targetProposal));
 await assert.rejects(()=>service.link(rid,recovery.bootstrap));
 await assert.rejects(()=>service.panelStatus(eid,linked.session));
 assert.equal((await current.get(other)).planRevisionHash,revision);
 assert.equal((await executions.get(other,2)).state.phase,'INTERRUPTED');
 await service.stop(rid);
 const changed=await current.updateIntegrations(other,pointer.version,pointer.integrations);
 await assert.rejects(()=>service.issueRecovery(stopped,changed.planner,changed.version));
 await db.undoLastMigration(); // Empty v9 multi-agent tables only.
 await assert.rejects(()=>db.undoLastMigration(),/evidence cannot be rolled back/);
});
