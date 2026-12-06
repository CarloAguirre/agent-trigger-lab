import type {IncomingMessage,ServerResponse} from 'node:http';
import {LocalSecurityPolicy} from './local-security.policy.js';
import {sendLocalJson} from './local-http.filter.js';
import {createProjectRoutes} from '../common/http/project-http.js';
import {createIntegrationRoutes} from '../common/http/integration-http.js';
import {createPlanningRoutes} from '../common/http/planning-http.js';
import {createOrchestrationRoutes} from '../common/http/orchestration-http.js';

type LegacyHandler=(req:IncomingMessage,res:ServerResponse)=>Promise<unknown>;
type Route=(req:IncomingMessage,res:ServerResponse)=>boolean;

export function createLocalHttpMiddleware(policy:LocalSecurityPolicy,compatibility:LegacyHandler,openApiDocument?:()=>unknown){
 // Existing parsers are bound to a per-request continuation, not a second
 // Express app or listener. Keep their stateful import lock across requests.
 const continuations=new WeakMap<IncomingMessage,()=>void>();
 const dispatch=(req:IncomingMessage)=>{
  const next=continuations.get(req);
  if(!next)throw Error('Missing local route continuation');
  continuations.delete(req);
  next();
 };
 const routes:Route[]=[createProjectRoutes(dispatch),createIntegrationRoutes(dispatch),createPlanningRoutes(dispatch),createOrchestrationRoutes(dispatch)];
 return (req:IncomingMessage,res:ServerResponse,next:()=>void)=>{
  policy.headers(res);
  const denial=policy.check(req);
  if(denial){sendLocalJson(res,denial.status,denial.error);return;}
  if(req.url==='/api/openapi.json'&&req.method==='GET'&&openApiDocument){
   const document=openApiDocument();
   if(!document){sendLocalJson(res,503,'API documentation unavailable');return;}
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});
   res.end(JSON.stringify(document));
   return;
  }
  continuations.set(req,next);
  try{
   if(routes.some(route=>route(req,res)))return;
   continuations.delete(req);
   // Only the legacy shell/task surface and invalid route/method responses
   // remain here. The compatibility handler cannot run migrated project actions.
   void compatibility(req,res).catch(()=>sendLocalJson(res,500,'Internal server error'));
  }catch{
   continuations.delete(req);
   sendLocalJson(res,500,'Internal server error');
  }
 };
}
