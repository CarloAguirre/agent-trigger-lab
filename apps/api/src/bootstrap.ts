import 'reflect-metadata';
import {BadRequestException,ValidationPipe} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {createApiDocument} from './common/openapi/api-document.js';
import type {OpenAPIObject} from '@nestjs/swagger';
import {homedir} from 'node:os';
import {join} from 'node:path';
import type {Server} from 'node:http';
import {PORTS,WEB_ORIGIN} from '@agent/contracts';
import {createControlHandler} from '../src/control-server.mjs';
import type {LocalControlOptions} from './config/runtime-options.js';
import {createProjects} from './modules/projects/repositories/file-project.store.js';
import {importProjectWorkbook} from './modules/projects/services/project-import.service.js';
import {createIntegrations} from './modules/integrations/repositories/file-integration.store.js';
import {createPlanner} from './modules/planning/repositories/file-planner.store.js';
import {createPlanningChannel} from './modules/planning/services/planning-channel.js';
import {createRunner} from './modules/orchestration/services/pilot-runner.js';
import {createProjectRunner} from './modules/orchestration/services/general-runner.js';
import {readActivation} from './database/storage-activation.js';
import {createPostgresRuntime} from './database/postgres-runtime.js';
import {sendLocalJson} from './security/local-http.filter.js';
import {AppModule} from './app.module.js';
import {loadApiConfig} from './config/api-config.js';
import {LocalSecurityPolicy} from './security/local-security.policy.js';
import {createLocalHttpMiddleware} from './security/local-http.middleware.js';
import {createUnifiedLinkHandler} from './modules/orchestration/infrastructure/unified-link-http.js';
import {createLocalCdHandler} from './modules/local-cd/local-cd.http.js';
import {createMultiLocalHandler} from './modules/multi-agent/infrastructure/multi-local-http.js';
import {createMultiClaimHandler} from './modules/multi-agent/infrastructure/multi-claim-http.js';
import {createUnifiedLocalHandler} from './modules/orchestration/infrastructure/unified-local-http.js';

type Options=LocalControlOptions&{database?:{url:string;schema?:string;requireActivation?:boolean}};
type ExpressInstance={disable(name:string):void;set(name:string,value:unknown):void};

export async function createNestControl(options:Options={}){
 if(options.unifiedExecution&&(!options.unifiedBridgeKey||!options.database))throw Error('Unified execution requires PostgreSQL and bridge authorization');
 if(options.multiAgent&&(!options.database||!options.multiBridgeKey||!options.multiClaimKey||options.multiBridgeKey===options.multiClaimKey||options.unifiedBridgeKey||options.unifiedExecution||!options.localCd))throw Error('Multi-agent execution requires PostgreSQL, isolated MCP and local CD');
 if(options.localCd&&!options.unifiedExecution&&!options.multiAgent)throw Error('Local CD requires unified execution');
 const port=options.port??PORTS.api;
 const webOrigin=options.webOrigin===undefined?WEB_ORIGIN:options.webOrigin;
 const stateRoot=options.stateRoot??join(homedir(),'.agent-trigger-lab');
 const security=new LocalSecurityPolicy(port,webOrigin,options.token);
 if(!options.database&&readActivation(stateRoot))throw Error('PostgreSQL already activated; JSON runtime disabled');
 let ownershipLost=false,shutdownOnLoss=()=>{};
 const pg=options.database?await createPostgresRuntime({...options,...options.database,stateRoot,onOwnershipLost:()=>{ownershipLost=true;shutdownOnLoss();}}):undefined;
 const store=pg?.projects??createProjects(stateRoot);
 const integrations=pg?.integrations??createIntegrations(stateRoot,options.integrationOptions);
 const planner=pg?.planner??createPlanner(stateRoot,{...options.integrationOptions,generic:true});
 const channel=pg?.channel??createPlanningChannel(planner,options.planningBridge,{generic:true});
 const previewOnly=!!(pg&&(options.unifiedBridgeKey||options.multiAgent));
 const rejectLegacy=async()=>{throw Error('Modo v8.1: usa Play del workspace unificado; planificación histórica deshabilitada.');};
 const runnerOptions={planner,projects:store,integrations,...options.integrationOptions,...options.runnerOptions};
 const legacy=pg?.legacy??createRunner(stateRoot,{...runnerOptions,sequence:true});
 const general=pg?.general??createProjectRunner(stateRoot,runnerOptions);
 const compatibility=createControlHandler({...options,token:security.token,port,webOrigin,stateRoot,compatibilityOnly:true});
 let stopping=false,closing:Promise<void>|undefined;
 const closeRuntime=()=>closing??=(async()=>{
  stopping=true;
  try{await compatibility.close();}
  finally{
   if(pg)await pg.close();
   else {
    const outcomes=await Promise.allSettled([legacy.close(),general.close()]);
    if(outcomes.some(x=>x.status==='rejected'))throw Error('Runner shutdown not confirmed');
   }
  }
 })();
 // NestFactory returns a proxy. Assigning app.close is not a reliable way
 // to override the application lifecycle. Register actual Nest shutdown hooks.
 const lifecycle={beforeApplicationShutdown(){stopping=true;},onApplicationShutdown:closeRuntime};
 const app=await NestFactory.create(AppModule.register({
  list:async()=>store.list(),get:async id=>store.get(id),importWorkbook:data=>pg?pg.projects.importWorkbook(data):importProjectWorkbook(store as ReturnType<typeof createProjects>,data)
 },{
  repositories:()=>integrations.repositories(),options:repo=>integrations.options(repo),health:()=>integrations.health(),configureGithub:(id,data)=>integrations.configureGithub(id,data),get:async id=>integrations.get(id),
  configureChat:async(id,data)=>integrations.configureChat(id,data),
  configurePstack:async(id,data)=>integrations.configurePstack(id,data),
 },{assertExists:async id=>{await store.get(id);}},{project:async id=>store.get(id),config:async id=>integrations.get(id),prepare:previewOnly&&!options.multiAgent?rejectLegacy:(p,c)=>planner.prepare(p,c),...channel,
  ...(previewOnly?{dispatch:rejectLegacy,sync:rejectLegacy}:{}),
  get:async id=>planner.get(id),propose:previewOnly&&!options.multiAgent?rejectLegacy:async(p,c,data)=>planner.propose(p,c,data),approve:previewOnly&&!options.multiAgent?rejectLegacy:async(p,c,data)=>planner.approve(p,c,data)
 },{project:async id=>store.get(id),config:async id=>integrations.get(id),plan:async id=>planner.get(id),legacy,general,previewOnly},security,lifecycle,{stateRoot,databaseUrl:options.database?.url??null}),{bodyParser:false,logger:false,abortOnError:false}).catch(async error=>{await closeRuntime();throw error;});
 try{
  app.useGlobalPipes(new ValidationPipe({
   whitelist:true,forbidNonWhitelisted:true,transform:true,
   exceptionFactory:()=>new BadRequestException({error:'Solicitud inválida'})
  }));
  const express=app.getHttpAdapter().getInstance() as ExpressInstance;
  express.disable('x-powered-by');
  express.disable('etag');
  express.set('trust proxy',false);
  app.use((req:import('node:http').IncomingMessage,res:import('node:http').ServerResponse,next:()=>void)=>{
   if(ownershipLost||stopping){security.headers(res);sendLocalJson(res,503,'ACC runtime unavailable');return;}
   next();
  });
  let document:OpenAPIObject|undefined;
  const planningKey=options.multiAgent?options.multiClaimKey:options.unifiedBridgeKey;
  if(pg&&planningKey){
   const internal=createUnifiedLinkHandler(port,planningKey,pg.unifiedLink,pg.assertOwned);
   const local=createUnifiedLocalHandler(security,pg.unifiedLocal);
   app.use((req:import('node:http').IncomingMessage,res:import('node:http').ServerResponse,next:()=>void)=>{if(!internal(req,res)&&!local(req,res))next();});
  }
  if(pg?.multiRuntime&&options.multiClaimKey){
   const claim=createMultiClaimHandler(port,options.multiClaimKey,pg.multiRuntime.claim,pg.assertOwned),local=createMultiLocalHandler(security,pg.multiRuntime,pg.assertOwned);
   app.use((req:import('node:http').IncomingMessage,res:import('node:http').ServerResponse,next:()=>void)=>{if(!claim(req,res)&&!local(req,res))next()});
  }
  if(pg?.localCd){const handler=createLocalCdHandler(security,pg.localCd,pg.assertOwned);app.use((req:import('node:http').IncomingMessage,res:import('node:http').ServerResponse,next:()=>void)=>{if(!handler(req,res))next();});}
  app.use(createLocalHttpMiddleware(security,compatibility.handle,()=>document));
  await app.init();
  document=createApiDocument(app);
  shutdownOnLoss=()=>{void app.close().catch(()=>{process.exitCode=1;});};
  if(ownershipLost)throw Error('ACC PostgreSQL ownership lost');
  const server=app.getHttpServer() as Server;
  server.requestTimeout=150000;
  // Support callers that close the raw HTTP server as well as app.close().
  // Both paths share the same promise; Nest awaits it in onApplicationShutdown.
  server.once('close',()=>{void closeRuntime().catch(()=>{process.exitCode=1;});});
  return {server,token:security.token,origin:security.origin,app};
 }catch(error){try{await app.close();}finally{await closeRuntime();}throw error;}
}

export async function startNestControl(){
 const {stateRoot,databaseUrl:url}=loadApiConfig();
 if(!readActivation(stateRoot))throw Error('PostgreSQL activation required. Run npm run db:activate offline.');
 const unifiedBridgeKey=process.env.ACC_UNIFIED_BRIDGE_KEY,unifiedExecution=process.env.ACC_UNIFIED_EXECUTION==='1';
 const localCd=process.env.ACC_LOCAL_CD==='1',multiAgent=process.env.ACC_MULTI_AGENT==='1';
 const multiBridgeKey=process.env.ACC_MULTI_BRIDGE_KEY,multiClaimKey=process.env.ACC_MULTI_CLAIM_KEY;
 delete process.env.ACC_MULTI_AGENT;delete process.env.ACC_MULTI_BRIDGE_KEY;delete process.env.ACC_MULTI_CLAIM_KEY;
 delete process.env.ACC_UNIFIED_BRIDGE_KEY;delete process.env.ACC_UNIFIED_EXECUTION;delete process.env.ACC_LOCAL_CD;
 const {server,token,origin,app}=await createNestControl({stateRoot,database:{url,requireActivation:true},unifiedBridgeKey,unifiedExecution,localCd,multiAgent,multiBridgeKey,multiClaimKey});
 try{await app.listen(PORTS.api,'127.0.0.1');}
 catch(error){await app.close().catch(()=>{});throw error;}
 console.log('API local (NestJS / PostgreSQL): '+origin+'\nFrontend: '+WEB_ORIGIN+'\nCódigo de sesión local: '+token+'\nNo compartas este código ni expongas la API.');
 let stopping=false;
 const shutdown=()=>{if(stopping)return;stopping=true;void app.close().catch(()=>{process.exitCode=1;}).finally(()=>{if(process.connected)process.disconnect?.();});};
 for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,shutdown);
 process.on('message',message=>{if(message==='acc-shutdown')shutdown();});
 process.once('disconnect',shutdown);
 return server;
}
