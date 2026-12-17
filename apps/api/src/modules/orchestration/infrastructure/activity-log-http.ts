import type {ClaudeAccountUsage} from '@agent/contracts';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {LocalSecurityPolicy} from '../../../security/local-security.policy.js';
import {sendLocalJson} from '../../../security/local-http.filter.js';
import type {createActivityLogRepository} from '../repositories/activity-log.repository.js';
const route=/^\/api\/projects\/([a-f0-9-]{36})\/activity-log\?activityId=([^&]+)&after=(\d{1,10})$/;
const planningRoute=/^\/api\/projects\/([a-f0-9-]{36})\/planning-log\?after=(\d{1,10})$/;
const developmentRoute=/^\/api\/projects\/([a-f0-9-]{36})\/development-log\?(?:launchId=([a-f0-9-]{36})&)?after=(\d{1,10})$/;
const usageRoute=/^\/api\/projects\/([a-f0-9-]{36})\/claude-usage$/;
export function createActivityLogHandler(security:LocalSecurityPolicy,logs:ReturnType<typeof createActivityLogRepository>,assertOwned:()=>void,accountUsage?:()=>Promise<ClaudeAccountUsage>){
 return (req:IncomingMessage,res:ServerResponse):boolean=>{
  const m=route.exec(req.url??''),planning=planningRoute.exec(req.url??''),usage=usageRoute.exec(req.url??''),development=developmentRoute.exec(req.url??'');const account=req.url==='/api/claude-account-usage';if(!m&&!planning&&!usage&&!development&&!account)return false;
  security.headers(res);const denial=security.check(req,true);if(denial){sendLocalJson(res,denial.status,denial.error);return true}
  if(req.method!=='GET'){sendLocalJson(res,405,'Invalid method');return true}
  void(async()=>{try{assertOwned();const data=account?(accountUsage?await accountUsage():{status:'unavailable',snapshot:null}):usage?await logs.usage(usage[1]):development?await logs.readDevelopment(development[1],development[2],Number(development[3])):planning?await logs.read(planning[1],null,Number(planning[2])):await logs.read(m![1],decodeURIComponent(m![2]),Number(m![3]));if(!res.destroyed){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}}catch{if(!res.destroyed)sendLocalJson(res,409,'Registro de ejecución no disponible')}})();
  return true;
 };
}
