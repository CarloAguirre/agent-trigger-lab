import http from 'node:http';
import {MAX_WORKSPACE_DETAILS_BYTES} from '@agent/contracts/workspace-details';
import {record} from '../shared/security/tickets.mjs';
import {json,readJson,localPort} from './http.mjs';
import type {createActivityBridge} from '../modules/execution/activity-bridge.mjs';
import type {createPlanningBridge} from '../modules/planning/planning-bridge.mjs';
import type {createDiagnostics} from '../modules/legacy/diagnostics.mjs';
import type {createMultiAgentTools} from '../modules/workspace/multi-agent-tools.mjs';
// Local emitter only. Never expose through the public MCP listener.
export function createAdminServer(activity:ReturnType<typeof createActivityBridge>,planning:ReturnType<typeof createPlanningBridge>,diagnostics:ReturnType<typeof createDiagnostics>,multi?:ReturnType<typeof createMultiAgentTools>){
 const admin=http.createServer(async(req,res)=>{
  const path=req.url;
  if(path==='/multi-agent-v90'){
   if(!multi)return json(res,404,{error:'not found'});
   if(req.method!=='POST'||req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:'+localPort(admin)||req.headers.origin||!String(req.headers['content-type']).startsWith('application/json')||!multi.authenticated(req.headers.authorization))return json(res,403,{error:'Local supervisor only'});
   try{return json(res,200,multi.admin(await readJson(req,25000)))}catch{return json(res,400,{error:'invalid multi-agent operation'})}
  }
  if(multi)return json(res,404,{error:'not found'});
  if(req.method!=='POST'||!path||!['/emit','/ci-report-v5','/planner-v67','/activity-v68','/workspace-details'].includes(path))return json(res,404,{error:'not found'});
  if(!String(req.headers['content-type']).startsWith('application/json')||req.headers.origin)return json(res,403,{error:'Local CLI only'});
  try{
   if(['/workspace-details','/activity-v68','/planner-v67'].includes(path)&&req.headers.host!=='127.0.0.1:'+localPort(admin))return json(res,403,{error:'Loopback required'});
   if(path==='/workspace-details'){
    const data=await readJson(req,MAX_WORKSPACE_DETAILS_BYTES+1024);if(record(data).action!=='workspace-details')return json(res,400,{error:'invalid payload'});
    return json(res,200,activity.admin(data));
   }
   if(path==='/activity-v68')return json(res,200,activity.admin(await readJson(req,25000)));
   if(path==='/planner-v67')return json(res,200,{job:planning.admin(await readJson(req,150000))});
   const body=await readJson(req);
   const reply=path==='/ci-report-v5'?diagnostics.publishCi(body):diagnostics.emit(body);
   return json(res,reply.status,reply.body);
  }catch{return json(res,400,{error:'invalid payload'})}
 });
 return admin;
}
