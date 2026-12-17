import http from 'node:http';
import {createAccountUsageReader} from '../modules/claude/account-usage.mjs';
import {exact,digest,matchesTicket} from '../shared/security/tickets.mjs';
import type {createClaudeCoordinator} from '../modules/claude/coordinator.mjs';
import {unifiedId} from '@agent/contracts';
import {MAX_WORKSPACE_DETAILS_BYTES} from '@agent/contracts/workspace-details';
import {record} from '../shared/security/tickets.mjs';
import {json,readJson,localPort} from './http.mjs';
import type {createActivityBridge} from '../modules/execution/activity-bridge.mjs';
import type {createPlanningBridge} from '../modules/planning/planning-bridge.mjs';
import type {createDiagnostics} from '../modules/legacy/diagnostics.mjs';
// Local emitter only. Never expose through the public MCP listener.
export function createAdminServer(activity:ReturnType<typeof createActivityBridge>,planning:ReturnType<typeof createPlanningBridge>,diagnostics:ReturnType<typeof createDiagnostics>,claude?:{key:string;coordinator:ReturnType<typeof createClaudeCoordinator>}){
 const claudeDigest=claude?digest(claude.key):undefined,accountUsage=claude?createAccountUsageReader():undefined;
 const admin=http.createServer(async(req,res)=>{
  const path=req.url;
  if(path==='/claude-v83'){
   const provided=req.headers.authorization;
   if(!claude||req.method!=='POST'||req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:'+localPort(admin)||req.headers.origin!==undefined||req.headers['content-type']!=='application/json'||typeof provided!=='string'||!provided.startsWith('Bearer ')||!matchesTicket(provided.slice(7),claudeDigest))return json(res,403,{error:'Local Claude control unavailable'});
   try{const data=await readJson(req);if(exact(data,['action'])&&data.action==='account-usage')return json(res,200,await accountUsage!.read());if(exact(data,['action'])&&data.action==='stop'){await claude.coordinator.stop();return json(res,200,{stopped:true})}if(exact(data,['action','launchId'])&&data.action==='stop'&&unifiedId(data.launchId)){await claude.coordinator.stop(data.launchId);return json(res,200,{stopped:true})}if(exact(data,['action','launchId','after'])&&data.action==='progress'&&typeof data.launchId==='string'&&typeof data.after==='number'&&Number.isSafeInteger(data.after)&&data.after>=0)return json(res,200,claude.coordinator.progress(data.launchId,data.after));if(exact(data,['action','scope'])&&data.action==='evidence')return json(res,200,{evidence:claude.coordinator.evidence(data.scope)});return json(res,200,claude.coordinator.start(data))}catch{return json(res,409,{error:'Local Claude launch unavailable'})}
  }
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
