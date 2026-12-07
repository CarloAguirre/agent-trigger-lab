import {NestFactory} from '@nestjs/core';
import {DataSource} from 'typeorm';
import {DatabaseModule} from './database.module.js';
import {assertActivated} from './storage-activation.js';
import {RuntimeLease} from './runtime-lease.js';
import {createActivityBridge} from '../modules/orchestration/infrastructure/runner-transport.js';
import {PostgresProjectStore} from '../modules/projects/repositories/postgres-project.store.js';
import {CurrentProjectStateRepository} from '../modules/projects/repositories/current-project-state.repository.js';
import {CurrentExecutionStateRepository} from '../modules/orchestration/repositories/current-execution-state.repository.js';
import {PostgresIntegrationStore} from '../modules/integrations/repositories/postgres-integration.store.js';
import {PostgresPlannerStore} from '../modules/planning/repositories/postgres-planner.store.js';
import {PostgresRunnerStore,PostgresPilotRunnerStore} from '../modules/orchestration/repositories/postgres-runner.store.js';
import {PostgresUnifiedLaunchStore} from '../modules/orchestration/repositories/postgres-unified-launch.store.js';
import {createUnifiedLaunchLifecycle} from '../modules/orchestration/services/unified-launch-lifecycle.js';
import {createUnifiedExecutionService} from '../modules/orchestration/services/unified-execution.service.js';
import {createUnifiedLocalService} from '../modules/orchestration/services/unified-local.service.js';
import {preparePlannerState} from '../modules/planning/services/planner-state.js';
import {createRunner} from '../modules/orchestration/services/pilot-runner.js';
import {createProjectRunner} from '../modules/orchestration/services/general-runner.js';
import {createPlanningChannel,callBridge} from '../modules/planning/services/planning-channel.js';
import {createLocalCd} from '../modules/local-cd/local-cd.service.js';
import {PostgresMultiExecutionStore} from '../modules/multi-agent/repositories/postgres-multi-execution.store.js';
import {createMultiMcpClient} from '../modules/multi-agent/infrastructure/multi-mcp-client.js';
import {createMultiRuntime,fencePersistedMultiRuns} from '../modules/multi-agent/services/multi-runtime.js';
import type {RuntimeOptions} from '../config/runtime-options.js';

type Options=RuntimeOptions&{url:string;schema?:string;requireActivation?:boolean;stateRoot:string;onOwnershipLost:()=>void};
export async function createPostgresRuntime(options:Options){
 if(options.multiAgent&&(!options.multiBridgeKey||!options.multiClaimKey||options.multiBridgeKey===options.multiClaimKey||options.unifiedBridgeKey||options.unifiedExecution||!options.localCd))throw Error('Invalid multi-agent runtime options');
 const context=await NestFactory.createApplicationContext(DatabaseModule.register(options.url,options.schema),{logger:false,abortOnError:false});
 const db=context.get(DataSource);
 let lease:RuntimeLease|undefined;
 let onLoss=()=>{};
 try{
  lease=await RuntimeLease.acquire(db,()=>{options.onOwnershipLost();onLoss();});
  if(await db.showMigrations())throw Error('Pending database migrations');
  if(options.requireActivation)await assertActivated(db,options.stateRoot);
  const projects=context.get(PostgresProjectStore),current=context.get(CurrentProjectStateRepository),executions=context.get(CurrentExecutionStateRepository);
  const integrations=new PostgresIntegrationStore(current,{...options.integrationOptions,mcpMode:options.multiAgent?'multi-agent':'legacy'});
  const planner=new PostgresPlannerStore(current,{...options.integrationOptions,generic:true});
  const rawActivity=options.runnerOptions?.bridge??createActivityBridge(),rawPlanning=options.planningBridge??callBridge;
  const owned=lease;
  const unifiedLaunches=context.get(PostgresUnifiedLaunchStore),multiStore=context.get(PostgresMultiExecutionStore);
  const activityBridge=async (data:Record<string,unknown>)=>{
   if(options.multiAgent)throw Error('Historical dispatch disabled in multi-agent mode');
   if(data.action==='start'||data.action==='session-reset')owned.assertOwned();
   if(options.unifiedExecution&&data.action==='start'){
    const launch=await unifiedLaunches.active(),c=data.context as Record<string,unknown>|undefined;
    if(!launch||!c||launch.executionAuthorized!==true||!launch.promotedRevisionHash||!['PLAN_VALIDATED','RUNNING'].includes(launch.phase)||Date.now()>=launch.grant.expiresAt||c.projectId!==launch.grant.projectId||c.proposalHash!==launch.decision?.proposalHash||c.repository!==launch.grant.repository||c.branch!==launch.grant.developmentBranch)throw Error('No hay autorización de despacho unificada');
    const live=await current.get(launch.grant.projectId);
    if(live.planRevisionHash!==launch.promotedRevisionHash||live.version!==launch.projectVersion+1)throw Error('Revisión de ejecución cambió');
    owned.assertOwned();
   }
   return rawActivity(data);
  };
  const planningBridge:typeof callBridge=async data=>{
   if(options.multiAgent)throw Error('Historical MCP planning disabled in multi-agent mode');
   if(data.action!=='cancel')owned.assertOwned();
   return rawPlanning(data);
  };
  async function revoke(id:string){
   await activityBridge({action:'session-stop',projectId:id});
   await activityBridge({action:'cancel',projectId:id});
   await planningBridge({action:'cancel',projectId:id});
  }
  // Recover only after exclusive ownership. No restoration of sessions,
  // tickets, timers or turns. Every project must have a valid current pointer.
  owned.assertOwned();
  await unifiedLaunches.revokeActive();
  const known=await projects.list();
  await fencePersistedMultiRuns(multiStore,known.map(p=>p.id),()=>owned.assertOwned());
  for(const {id} of known){
   await current.get(id);
   if(!options.multiAgent)await revoke(id);
   for(const engine of [1,2] as const){
    const record=await executions.get(id,engine);
    if(record)await executions.markInterrupted(id,engine,record.version,new Date());
   }
  }
  lease.assertOwned();
  const channel=createPlanningChannel(planner,planningBridge,{generic:true});
  const generalStore=context.get(PostgresRunnerStore),pilotStore=context.get(PostgresPilotRunnerStore);
  const runnerOptions={...options.integrationOptions,...options.runnerOptions,planner,projects,integrations,bridge:activityBridge};
  const localCd=options.localCd&&(options.unifiedExecution||options.multiAgent)?createLocalCd(Date.now,{allowCombined:options.multiAgent===true}):undefined;
  const multiRuntime=options.multiAgent&&options.multiBridgeKey&&localCd?createMultiRuntime({store:multiStore,current:id=>current.get(id),client:createMultiMcpClient(options.multiBridgeKey),localCd,assertOwned:()=>owned.assertOwned()}):undefined;
  const general=createProjectRunner(options.stateRoot,{...runnerOptions,localCd,storage:generalStore,loadContext:id=>generalStore.loadContext(id)});
  const legacy=createRunner(options.stateRoot,{...runnerOptions,storage:pilotStore,loadContext:id=>pilotStore.loadContext(id),sequence:true});
  const lifecycle=createUnifiedLaunchLifecycle(unifiedLaunches);
  const execution=options.unifiedExecution&&options.unifiedBridgeKey?createUnifiedExecutionService({lifecycle,read:id=>unifiedLaunches.read(id),readPlanning:(id,rev)=>unifiedLaunches.readPlanning(id,rev),promote:(id,v,h,now)=>unifiedLaunches.promoteForExecution(id,v,h,now),project:id=>projects.get(id),current:id=>current.get(id),runner:general,assertOwned:()=>owned.assertOwned()}):undefined;
  const unifiedLink={...lifecycle,...(options.multiAgent?{registerPlan:async(id:string,session:string,proposal:unknown)=>{
   owned.assertOwned();const receipt=await lifecycle.registerPlan(id,session,proposal);owned.assertOwned();
   if(!receipt.status.proposalHash)throw Error('Invalid planning receipt');
   await unifiedLaunches.publishPreview(id,receipt.status.version,receipt.status.proposalHash);return receipt;
  }}:{}),...(execution?{start:execution.start,panelStatus:async(id:string,session:string)=>{await lifecycle.panelStatus(id,session);return execution.observe(id)},stopLinked:async(id:string,session:string)=>{await lifecycle.panelStatus(id,session);return execution.stop(id)}}:{})};
  const unifiedLocal=createUnifiedLocalService({lifecycle,execution,recoverySource:(id,revision)=>unifiedLaunches.recoverySource(id,revision),runner:id=>general.get(id),active:()=>unifiedLaunches.active(),project:id=>projects.get(id),current:id=>current.get(id),prepare:(project,config)=>preparePlannerState(project,config,{...options.integrationOptions,generic:true}),assertOwned:()=>owned.assertOwned(),assertIdle:async id=>{
   if(options.multiAgent){if(!multiRuntime||!(await multiRuntime.canPlan(id)))throw Error('Multi-agent runtime unavailable');return;}
   if(localCd)localCd.assertReady((await current.get(id)).integrations.github?.repository);
   if((await general.get(id))?.localCdRequired===true&&!localCd)throw Error('Esta ejecución requiere CD local; inicia ACC con --local-cd.');
   const session=await general.getSession(id);
   const phase=typeof session==='string'?session:session.phase;
   if((typeof session==='object'&&(session.busy||session.authorizationPending))||!['NONE','STOPPED','EXPIRED'].includes(phase))throw Error('Sesión MCP no disponible');
   for(const project of await projects.list())for(const engine of [1,2] as const){
    const record=await executions.get(project.id,engine);
    if(record&&['PREPARING','WAITING_COMMIT','WAITING_CI'].includes(record.state.phase))throw Error('Existe una ejecución activa');
   }
  }});
  let closing:Promise<void>|undefined;
  function close(){
   return closing??=(async()=>{
    try{
     const outcomes=await Promise.allSettled([multiRuntime?.close(),general.close(),legacy.close()]);
     localCd?.close();
     // Wait for both engines before releasing the shared database lease.
     if(outcomes.some(x=>x.status==='rejected'))throw Error('Runner shutdown not confirmed');
     owned.assertOwned();
     await unifiedLaunches.revokeActive();
     if(!options.multiAgent)for(const {id} of await projects.list())await revoke(id);
    }finally{try{await owned.release();}finally{await context.close();}}
   })();
  }
  onLoss=()=>{void close().catch(()=>{process.exitCode=1;});};
  owned.assertOwned();
  return {projects,integrations,planner,channel,general,legacy,unifiedLink,unifiedLocal,localCd,multiRuntime,assertOwned:()=>owned.assertOwned(),close};
 }catch(error){try{await lease?.release();}finally{await context.close();}throw error;}
}
