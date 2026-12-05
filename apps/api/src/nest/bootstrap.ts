import 'reflect-metadata';
import {BadRequestException,ValidationPipe} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {homedir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {PORTS,WEB_ORIGIN} from '@agent/contracts';
import {createControl,type ControlOptions} from '../../src/control-server.mjs';
import {createProjects} from '../../src/project-workspace.mjs';
import {importProjectWorkbook} from '../../src/project-import.mjs';
import {createIntegrations} from '../../src/integrations.mjs';
import {createIntegrationRoutes} from './integration-http.js';
import {createPlanner} from '../../src/planner.mjs';
import {createPlanningChannel} from '../../src/planning-channel.mjs';
import {createPlanningRoutes} from './planning-http.js';
import {createRunner} from '../../src/runner-v68.mjs';
import {createProjectRunner} from '../../src/project-runner.mjs';
import {createOrchestrationRoutes} from './orchestration-http.js';
import {AppModule} from './app.module.js';
import {createProjectRoutes} from './project-http.js';

type Options=Pick<ControlOptions,'token'|'port'|'webOrigin'|'stateRoot'|'integrationOptions'|'planningBridge'|'runnerOptions'>;
type ExpressHandler=((req:IncomingMessage,res:ServerResponse)=>void)&{disable(name:string):void};

export async function createNestControl(options:Options={}){
 const port=options.port??PORTS.api;
 const webOrigin=options.webOrigin===undefined?WEB_ORIGIN:options.webOrigin;
 const stateRoot=options.stateRoot??join(homedir(),'.agent-trigger-lab');
 const store=createProjects(stateRoot);
 const integrations=createIntegrations(stateRoot,options.integrationOptions);
 const planner=createPlanner(stateRoot,{...options.integrationOptions,generic:true});
 const channel=createPlanningChannel(planner,options.planningBridge,{generic:true});
 const runnerOptions={planner,projects:store,integrations,...options.integrationOptions,...options.runnerOptions};
 const legacy=createRunner(stateRoot,{...runnerOptions,sequence:true});
 const general=createProjectRunner(stateRoot,runnerOptions);
 const app=await NestFactory.create(AppModule.register({
  list:()=>store.list(),get:id=>store.get(id),importWorkbook:data=>importProjectWorkbook(store,data)
 },integrations,{assertExists:id=>{store.get(id);}},{project:id=>store.get(id),config:id=>integrations.get(id),...planner,...channel},{project:id=>store.get(id),config:id=>integrations.get(id),plan:id=>planner.get(id),legacy,general}),{bodyParser:false,logger:false,abortOnError:false});
 try{
  app.useGlobalPipes(new ValidationPipe({
   whitelist:true,forbidNonWhitelisted:true,transform:true,
   exceptionFactory:()=>new BadRequestException({error:'Solicitud inválida'})
  }));
  const handler=app.getHttpAdapter().getInstance() as ExpressHandler;
  handler.disable('x-powered-by');
  handler.disable('etag');
  await app.init();
  // No Nest listener: migrated endpoints are reachable only after the existing local
  // Host/Origin/bearer checks on the single compatibility HTTP server.
  const projectsRoute=createProjectRoutes(handler),integrationRoute=createIntegrationRoutes(handler),planningRoute=createPlanningRoutes(handler),orchestrationRoute=createOrchestrationRoutes(handler);
  const control=createControl({...options,port,webOrigin,stateRoot,projectStore:store,integrationStore:integrations,plannerStore:planner,planningChannel:channel,legacyRunner:legacy,generalRunner:general,projectRoutes:(req,res)=>projectsRoute(req,res)||integrationRoute(req,res)||planningRoute(req,res)||orchestrationRoute(req,res)});
  control.server.once('close',()=>{void app.close().catch(()=>{});});
  return {...control,app};
 }catch(error){legacy.close();general.close();await app.close();throw error;}
}

export async function startNestControl(){
 const {server,token,origin}=await createNestControl();
 await new Promise<void>((resolve,reject)=>{
  server.once('error',reject);
  server.listen(PORTS.api,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});
 });
 console.log('API local (NestJS + compatibility): '+origin+'\nFrontend: '+WEB_ORIGIN+'\nCódigo de sesión local: '+token+'\nNo compartas este código ni expongas la API.');
 for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>server.close());
 return server;
}
