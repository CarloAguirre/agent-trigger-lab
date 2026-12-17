import {validClaudeAccountUsage,type ClaudeAccountUsage,matchesClaudeLocalEvidence,type ClaudeLocalScope} from '@agent/contracts';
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
import {createActivityLogRepository,createActivityLogCollector} from '../modules/orchestration/repositories/activity-log.repository.js';
import {createLocalCd} from '../modules/local-cd/local-cd.service.js';
import type {RuntimeOptions} from '../config/runtime-options.js';

type Options=RuntimeOptions&{url:string;schema?:string;requireActivation?:boolean;stateRoot:string;onOwnershipLost:()=>void};
export async function createPostgresRuntime(options:Options){
 const context=await NestFactory.createApplicationContext(DatabaseModule.register(options.url,options.schema),{logger:false,abortOnError:false});
 const db=context.get(DataSource);
 let lease:RuntimeLease|undefined;
 let onLoss=()=>{};
 try{
  lease=await RuntimeLease.acquire(db,()=>{options.onOwnershipLost();onLoss();});
  if(await db.showMigrations())throw Error('Pending database migrations');
  if(options.requireActivation)await assertActivated(db,options.stateRoot);
  const projects=context.get(PostgresProjectStore),current=context.get(CurrentProjectStateRepository),executions=context.get(CurrentExecutionStateRepository);
  const integrations=new PostgresIntegrationStore(current,options.integrationOptions);
  const planner=new PostgresPlannerStore(current,{...options.integrationOptions,generic:true});
  const rawActivity=options.runnerOptions?.bridge??createActivityBridge(),rawPlanning=options.planningBridge??callBridge;
  const owned=lease;
  const unifiedLaunches=context.get(PostgresUnifiedLaunchStore);
  const activityBridge=async (data:Record<string,unknown>)=>{
   if(data.action==='start'||data.action==='session-reset')owned.assertOwned();
   if(options.unifiedExecution&&data.action==='start'){
    const launch=await unifiedLaunches.active(),c=data.context as Record<string,unknown>|undefined;
    if(!launch||!c||launch.executionAuthorized!==true||!launch.promotedRevisionHash||!['PLAN_VALIDATED','RUNNING'].includes(launch.phase)||Date.now()>=launch.grant.expiresAt||c.projectId!==launch.grant.projectId||c.proposalHash!==launch.decision?.proposalHash||c.repository!==launch.grant.repository||c.branch!==launch.grant.developmentBranch)throw Error('No hay autorización de despacho unificada');
    if(c.executionMode==='CLAUDE'&&(launch.profile?.agent!=='CLAUDE'||c.expiresAt!==launch.grant.expiresAt))throw Error('Vigencia de actividad Claude no coincide con autorización');
    const live=await current.get(launch.grant.projectId);
    if(live.planRevisionHash!==launch.promotedRevisionHash||live.version!==launch.projectVersion+1)throw Error('Revisión de ejecución cambió');
    owned.assertOwned();
   }
   return rawActivity(data);
  };
  const planningBridge:typeof callBridge=async data=>{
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
  for(const {id} of await projects.list()){
   await current.get(id);
   await revoke(id);
   for(const engine of [1,2] as const){
    const record=await executions.get(id,engine);
    if(record)await executions.markInterrupted(id,engine,record.version,new Date());
   }
  }
  lease.assertOwned();
  const channel=createPlanningChannel(planner,planningBridge,{generic:true});
  const generalStore=context.get(PostgresRunnerStore),pilotStore=context.get(PostgresPilotRunnerStore);
  const runnerOptions={...options.integrationOptions,...options.runnerOptions,planner,projects,integrations,bridge:activityBridge};
  const activityLogs=createActivityLogRepository(db);
  await activityLogs.initializeKnowledge();
  const readClaudeProgress=async(launchId:string,after:number)=>{owned.assertOwned();const r=await fetch('http://127.0.0.1:8788/claude-v83',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+options.unifiedBridgeKey},body:JSON.stringify({action:'progress',launchId,after}),redirect:'error',signal:AbortSignal.timeout(3000)});if(!r.ok)throw Error('Claude progress unavailable');return await r.json()};
  async function claudeAccountUsage():Promise<ClaudeAccountUsage>{
   owned.assertOwned();
   if(!(options.claudeCode||options.globalMode)||!options.unifiedBridgeKey)return {status:'unavailable',snapshot:null};
   const r=await fetch('http://127.0.0.1:8788/claude-v83',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+options.unifiedBridgeKey},body:JSON.stringify({action:'account-usage'}),redirect:'error',signal:AbortSignal.timeout(18000)});
   if(!r.ok)throw Error('Claude account quota unavailable');const v:unknown=await r.json();if(!validClaudeAccountUsage(v))throw Error('Invalid Claude account quota');return v;
  }
  const collector=createActivityLogCollector(readClaudeProgress,async(...args)=>{owned.assertOwned();await activityLogs.append(...args)});
  let logTimer:ReturnType<typeof setInterval>|undefined;
  let claudeLease:{launchId:string;repository:string;leaseId:string}|undefined;
  const localCd=(options.localCd||options.globalMode)&&options.unifiedExecution?createLocalCd(Date.now,async(leaseId,repository,after)=>{
   const lease=claudeLease;if(!lease||lease.leaseId!==leaseId||lease.repository!==repository)return {events:[],cursor:after};
   owned.assertOwned();const r=await fetch('http://127.0.0.1:8788/claude-v83',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+options.unifiedBridgeKey},body:JSON.stringify({action:'progress',launchId:lease.launchId,after}),redirect:'error',signal:AbortSignal.timeout(3000)});if(!r.ok)throw Error('Claude progress unavailable');const batch=await r.json();if(claudeLease!==lease)return {events:[],cursor:after};return batch;
  }):undefined;
  const claudeLocal=(options.claudeCode||options.globalMode)?{check:async(scope:ClaudeLocalScope)=>{owned.assertOwned();const r=await fetch('http://127.0.0.1:8788/claude-v83',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+options.unifiedBridgeKey},body:JSON.stringify({action:'evidence',scope}),redirect:'error',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('Local evidence relay unavailable');const v=(await r.json()).evidence;if(v===null)return null;if(!matchesClaudeLocalEvidence(v,scope))throw Error('Invalid local evidence relay');return v}}:undefined;
  const claudeDeadline=options.unifiedExecution&&options.globalMode?async(s:import('@agent/contracts').GeneralRunnerState)=>{
   owned.assertOwned();const launch=await unifiedLaunches.active();
   if(!launch||launch.executionAuthorized!==true||launch.profile?.agent!=='CLAUDE'||!['PLAN_VALIDATED','RUNNING'].includes(launch.phase)||launch.grant.projectId!==s.projectId||launch.decision?.proposalHash!==s.proposalHash||launch.grant.repository!==s.repository||launch.grant.developmentBranch!==s.branch||Date.now()>=launch.grant.expiresAt)throw Error('No hay autorización Claude vigente');
   return launch.grant.expiresAt;
  }:undefined;
  const general=createProjectRunner(options.stateRoot,{...runnerOptions,localCd,claudeLocal,claudeDeadline,integrationPr:options.integrationPr||options.globalMode,projectProfiles:options.globalMode,storage:generalStore,loadContext:id=>generalStore.loadContext(id)});
  const legacy=createRunner(options.stateRoot,{...runnerOptions,storage:pilotStore,loadContext:id=>pilotStore.loadContext(id),sequence:true});
  const lifecycle=createUnifiedLaunchLifecycle(unifiedLaunches);
  const execution=options.unifiedExecution&&options.unifiedBridgeKey?createUnifiedExecutionService({lifecycle,read:id=>unifiedLaunches.read(id),readPlanning:(id,rev)=>unifiedLaunches.readPlanning(id,rev),promote:(id,v,h,now)=>unifiedLaunches.promoteForExecution(id,v,h,now),project:id=>projects.get(id),current:id=>current.get(id),runner:general,assertOwned:()=>owned.assertOwned()}):undefined;
  function verifyClaudeLease(id:string){if(claudeLease?.launchId===id&&localCd?.claudeBinding(claudeLease.repository).leaseId!==claudeLease.leaseId)throw Error('Claude workspace disconnected');}
  const unifiedLink={...lifecycle,...(execution?{start:execution.start,panelStatus:async(id:string,session:string)=>{await lifecycle.panelStatus(id,session);verifyClaudeLease(id);return execution.observe(id)},stopLinked:async(id:string,session:string)=>{await lifecycle.panelStatus(id,session);return execution.stop(id)}}:{})};
  const dispatchClaude=(options.claudeCode||options.globalMode)?async(launchId:string,bootstrap:string)=>{
   if(!options.unifiedBridgeKey||!execution)throw Error('Claude execution unavailable');
   owned.assertOwned();const status=await lifecycle.get(launchId);await collector.start(launchId,status.projectId);const repository=(await current.get(status.projectId)).integrations.github?.repository;const binding=options.globalMode?localCd?.claudeBinding(repository):undefined;
   if(options.globalMode){if(!binding||!repository)throw Error('Claude workspace not connected');claudeLease={launchId,repository,leaseId:binding.leaseId};}
   const r=await fetch('http://127.0.0.1:8788/claude-v83',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+options.unifiedBridgeKey},body:JSON.stringify({launchId,bootstrap,...(binding?{workspace:binding.workspace}:{})}),redirect:'error',signal:AbortSignal.timeout(5000)});
   if(!r.ok||(await r.json())?.accepted!==true)throw Error('Claude dispatch unconfirmed');
   if(!logTimer){logTimer=setInterval(()=>{void collector.drain()},1000);logTimer.unref?.()}
   void collector.drain();
  }:undefined;
  const drainClaude=dispatchClaude?async(launchId:string)=>{
   owned.assertOwned();const r=await fetch('http://127.0.0.1:8788/claude-v83',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+options.unifiedBridgeKey},body:JSON.stringify({action:'stop',launchId}),redirect:'error',signal:AbortSignal.timeout(90000)});
   if(!r.ok||(await r.json())?.stopped!==true)throw Error('Pausa local no confirmada');
   await collector.drain();
  }:undefined;
  const unifiedLocal=createUnifiedLocalService({lifecycle,execution,dispatchClaude,drainClaude,globalMode:options.globalMode,recoverySource:(id,revision)=>unifiedLaunches.recoverySource(id,revision),runner:id=>general.get(id),active:()=>unifiedLaunches.active(),project:id=>projects.get(id),current:id=>current.get(id),prepare:(project,config)=>preparePlannerState(project,config,{...options.integrationOptions,generic:true}),assertOwned:()=>owned.assertOwned(),assertIdle:async (id,profile)=>{
   if(options.globalMode&&profile?.agent==='CLAUDE')localCd?.claudeBinding((await current.get(id)).integrations.github?.repository);
   if(localCd&&(options.globalMode?profile?.localCd:true))localCd.assertReady((await current.get(id)).integrations.github?.repository);
   const prior=await general.get(id);if(!options.globalMode&&prior&&(prior.claudeLocalRequired===true)!==!!claudeLocal)throw Error('El proyecto fue iniciado en otro modo de ejecución');
   if(!options.globalMode&&prior&&(prior.integrationPrRequired===true)!==!!options.integrationPr)throw Error('Conserva el modo de integración autorizado al iniciar el proyecto');
   if(prior?.localCdRequired===true&&!localCd)throw Error('Esta ejecución requiere CD local; inicia ACC con --local-cd.');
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
     if(logTimer)clearInterval(logTimer);await collector.drain();
     localCd?.close();
     const outcomes=await Promise.allSettled([general.close(),legacy.close()]);
     // Wait for both engines before releasing the shared database lease.
     if(outcomes.some(x=>x.status==='rejected'))throw Error('Runner shutdown not confirmed');
     owned.assertOwned();
     await unifiedLaunches.revokeActive();
     for(const {id} of await projects.list())await revoke(id);
    }finally{try{await owned.release();}finally{await context.close();}}
   })();
  }
  onLoss=()=>{void close().catch(()=>{process.exitCode=1;});};
  owned.assertOwned();
  return {projects,integrations,planner,channel,general,legacy,unifiedLink,unifiedLocal,localCd,activityLogs,claudeAccountUsage,assertOwned:()=>owned.assertOwned(),close};
 }catch(error){try{await lease?.release();}finally{await context.close();}throw error;}
}
