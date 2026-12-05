import 'reflect-metadata';
import {BadRequestException,ValidationPipe} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {homedir} from 'node:os';
import {join} from 'node:path';
import type {Server} from 'node:http';
import {PORTS,WEB_ORIGIN} from '@agent/contracts';
import {createControlHandler,type ControlOptions} from '../../src/control-server.mjs';
import {createProjects} from '../../src/project-workspace.mjs';
import {importProjectWorkbook} from '../../src/project-import.mjs';
import {createIntegrations} from '../../src/integrations.mjs';
import {createPlanner} from '../../src/planner.mjs';
import {createPlanningChannel} from '../../src/planning-channel.mjs';
import {createRunner} from '../../src/runner-v68.mjs';
import {createProjectRunner} from '../../src/project-runner.mjs';
import {createPostgresRuntime} from './database/postgres-runtime.js';
import {sendLocalJson} from './security/local-http.filter.js';
import {AppModule} from './app.module.js';
import {LocalSecurityPolicy} from './security/local-security.policy.js';
import {createLocalHttpMiddleware} from './security/local-http.middleware.js';

type Options=Pick<ControlOptions,'token'|'port'|'webOrigin'|'stateRoot'|'integrationOptions'|'planningBridge'|'runnerOptions'|'runner'>&{database?:{url:string;schema?:string}};
type ExpressInstance={disable(name:string):void;set(name:string,value:unknown):void};

export async function createNestControl(options:Options={}){
 const port=options.port??PORTS.api;
 const webOrigin=options.webOrigin===undefined?WEB_ORIGIN:options.webOrigin;
 const stateRoot=options.stateRoot??join(homedir(),'.agent-trigger-lab');
 const security=new LocalSecurityPolicy(port,webOrigin,options.token);
 let ownershipLost=false;
 const pg=options.database?await createPostgresRuntime({...options,...options.database,stateRoot,onOwnershipLost:()=>{ownershipLost=true;}}):undefined;
 const store=pg?.projects??createProjects(stateRoot);
 const integrations=pg?.integrations??createIntegrations(stateRoot,options.integrationOptions);
 const planner=pg?.planner??createPlanner(stateRoot,{...options.integrationOptions,generic:true});
 const channel=pg?.channel??createPlanningChannel(planner,options.planningBridge,{generic:true});
 const runnerOptions={planner,projects:store,integrations,...options.integrationOptions,...options.runnerOptions};
 const legacy=pg?.legacy??createRunner(stateRoot,{...runnerOptions,sequence:true});
 const general=pg?.general??createProjectRunner(stateRoot,runnerOptions);
 const compatibility=createControlHandler({...options,token:security.token,port,webOrigin,stateRoot,compatibilityOnly:true});
 const closeRuntime=async()=>{if(pg)await pg.close();else await Promise.all([legacy.close(),general.close()]);};
 const app=await NestFactory.create(AppModule.register({
  list:async()=>store.list(),get:async id=>store.get(id),importWorkbook:data=>pg?pg.projects.importWorkbook(data):importProjectWorkbook(store as ReturnType<typeof createProjects>,data)
 },{
  repositories:()=>integrations.repositories(),options:repo=>integrations.options(repo),health:()=>integrations.health(),configureGithub:(id,data)=>integrations.configureGithub(id,data),get:async id=>integrations.get(id),
  configureChat:async(id,data)=>integrations.configureChat(id,data),
  configurePstack:async(id,data)=>integrations.configurePstack(id,data),
 },{assertExists:async id=>{await store.get(id);}},{project:async id=>store.get(id),config:async id=>integrations.get(id),prepare:(p,c)=>planner.prepare(p,c),...channel,
  get:async id=>planner.get(id),propose:async(p,c,data)=>planner.propose(p,c,data),approve:async(p,c,data)=>planner.approve(p,c,data)
 },{project:async id=>store.get(id),config:async id=>integrations.get(id),plan:async id=>planner.get(id),legacy,general},security),{bodyParser:false,logger:false,abortOnError:false}).catch(async error=>{await closeRuntime();throw error;});
 try{
  app.useGlobalPipes(new ValidationPipe({
   whitelist:true,forbidNonWhitelisted:true,transform:true,
   exceptionFactory:()=>new BadRequestException({error:'Solicitud inválida'})
  }));
  const express=app.getHttpAdapter().getInstance() as ExpressInstance;
  express.disable('x-powered-by');
  express.disable('etag');
  express.set('trust proxy',false);
  let stopping=false;
  app.use((req:import('node:http').IncomingMessage,res:import('node:http').ServerResponse,next:()=>void)=>{
   if(ownershipLost||stopping){security.headers(res);sendLocalJson(res,503,'ACC runtime unavailable');return;}
   next();
  });
  app.use(createLocalHttpMiddleware(security,compatibility.handle));
  await app.init();
  const server=app.getHttpServer() as Server;
  server.requestTimeout=150000;
  const originalClose=app.close.bind(app);let closing:Promise<void>|undefined;
  app.close=()=>closing??=(async()=>{stopping=true;try{await originalClose();}finally{try{await compatibility.close();}finally{await closeRuntime();}}})();
  server.once('close',()=>{void app.close().catch(()=>{process.exitCode=1;});});
  return {server,token:security.token,origin:security.origin,app};
 }catch(error){try{await compatibility.close();await app.close();}finally{await closeRuntime();}throw error;}
}

export async function startNestControl(){
 const {server,token,origin,app}=await createNestControl();
 try{await app.listen(PORTS.api,'127.0.0.1');}
 catch(error){await app.close().catch(()=>{});throw error;}
 console.log('API local (NestJS): '+origin+'\nFrontend: '+WEB_ORIGIN+'\nCódigo de sesión local: '+token+'\nNo compartas este código ni expongas la API.');
 for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>{void app.close().catch(()=>{process.exitCode=1;});});
 return server;
}
