import {NestFactory} from '@nestjs/core';
import {DataSource} from 'typeorm';
import {DatabaseModule} from './database.module.js';
import {assertActivated} from './storage-activation.js';
import {RuntimeLease} from './runtime-lease.js';
import {PostgresProjectStore} from '../modules/projects/repositories/postgres-project.store.js';
import {CurrentProjectStateRepository} from '../modules/projects/repositories/current-project-state.repository.js';
import {CurrentExecutionStateRepository} from '../modules/orchestration/repositories/current-execution-state.repository.js';
import {PostgresIntegrationStore} from '../modules/integrations/repositories/postgres-integration.store.js';
import {PostgresPlannerStore} from '../modules/planning/repositories/postgres-planner.store.js';
import {PostgresRunnerStore,PostgresPilotRunnerStore} from '../modules/orchestration/repositories/postgres-runner.store.js';
import {createRunner} from '../../src/runner-v68.mjs';
import {createProjectRunner} from '../../src/project-runner.mjs';
import {createPlanningChannel,callBridge} from '../modules/planning/services/planning-channel.js';
import type {ControlOptions} from '../../src/control-server.mjs';

type Options=Pick<ControlOptions,'integrationOptions'|'runnerOptions'|'planningBridge'>&{url:string;schema?:string;requireActivation?:boolean;stateRoot:string;onOwnershipLost:()=>void};
async function defaultActivityBridge(data:Record<string,unknown>){
 const res=await fetch('http://127.0.0.1:8788/activity-v68',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(5000)});
 if(!res.ok)throw Error('MCP no disponible');return res.json();
}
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
  const rawActivity=options.runnerOptions?.bridge??defaultActivityBridge,rawPlanning=options.planningBridge??callBridge;
  const owned=lease;
  const activityBridge=async (data:Record<string,unknown>)=>{
   if(data.action==='start'||data.action==='session-reset')owned.assertOwned();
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
  const general=createProjectRunner(options.stateRoot,{...runnerOptions,storage:generalStore,loadContext:id=>generalStore.loadContext(id)});
  const legacy=createRunner(options.stateRoot,{...runnerOptions,storage:pilotStore,loadContext:id=>pilotStore.loadContext(id),sequence:true});
  let closing:Promise<void>|undefined;
  function close(){
   return closing??=(async()=>{
    try{
     const outcomes=await Promise.allSettled([general.close(),legacy.close()]);
     // Wait for both engines before releasing the shared database lease.
     if(outcomes.some(x=>x.status==='rejected'))throw Error('Runner shutdown not confirmed');
     owned.assertOwned();
     for(const {id} of await projects.list())await revoke(id);
    }finally{try{await owned.release();}finally{await context.close();}}
   })();
  }
  onLoss=()=>{void close().catch(()=>{process.exitCode=1;});};
  owned.assertOwned();
  return {projects,integrations,planner,channel,general,legacy,assertOwned:()=>owned.assertOwned(),close};
 }catch(error){try{await lease?.release();}finally{await context.close();}throw error;}
}
