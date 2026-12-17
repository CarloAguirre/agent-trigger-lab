import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validQuotaResetText,type ClaudeAccountQuota,type ClaudeAccountSnapshot,type ClaudeAccountUsage} from '@agent/contracts';
import {record} from '../../shared/security/tickets.mjs';
import {executable,runCommand,userEnvironment,type Command} from './process.mjs';
const invalid=()=>Error('Claude account quota unavailable');
// Only the locally confirmed CLI release is enabled. A different version
// requires explicit compatibility verification; never fall back to a prompt.
export const verifiedUsageVersion='2.1.350 (Claude Code)';
export const usageArgs=Object.freeze(['-p','--no-session-persistence','--strict-mcp-config','--disallowedTools','*','--output-format','json','/usage']);
export function parseAccountUsage(raw:string,observedAt:number):ClaudeAccountSnapshot{
 const data=record(JSON.parse(raw)),usage=record(data.usage);
 if(data.type!=='result'||data.subtype!=='success'||data.is_error!==false||data.local_command!=='usage'||data.num_turns!==0||data.duration_api_ms!==0||data.total_cost_usd!==0||!['input_tokens','output_tokens','cache_creation_input_tokens','cache_read_input_tokens'].every(k=>usage[k]===0)||typeof data.result!=='string'||data.result.length>24000)throw invalid();
 const text=data.result;
 if(!text.startsWith('You are currently using your subscription to power your Claude Code usage'))throw invalid();
 const lines=text.split(/\r?\n/);
 function parse(label:string):ClaudeAccountQuota{
  const matches=lines.filter(l=>l.startsWith(label+':'));
  if(matches.length!==1)throw invalid();
  const m=/^(\d{1,3}(?:\.\d{1,2})?)% used(?: · [^·\r\n]{1,80})?(?: · resets (.+))?$/.exec(matches[0].slice(label.length+1).trim());
  if(!m)throw invalid();
  const n=Number(m[1]),reset=m[2]??null;
  if(n>100||reset!==null&&!validQuotaResetText(reset))throw invalid();
  return {usedPercent:n,resetText:reset};
 }
 return {observedAt,session:parse('Current session'),week:parse('Current week (all models)')};
}
export function createAccountUsageReader(command:Command=runCommand,resolveExecutable=executable,now=Date.now){
 let snapshot:ClaudeAccountSnapshot|null=null,lastAttempt:number|null=null,ok=false,pending:Promise<ClaudeAccountUsage>|undefined;
 function current():ClaudeAccountUsage{
  return snapshot?{status:ok&&now()-snapshot.observedAt<=120000?'fresh':'stale',snapshot:structuredClone(snapshot)}:{status:'unavailable',snapshot:null};
 }
 async function query(){
  const cwd=await mkdtemp(join(tmpdir(),'acc-quota-'));
  try{
   const claude=await resolveExecutable('claude'),env=userEnvironment(),signal=new AbortController().signal;
   const version=await command(claude,['--version'],{cwd,env,signal,timeout:5000,maxBytes:4096});
   if(version.code!==0||version.stdout.trim()!==verifiedUsageVersion)throw invalid();
   const result=await command(claude,[...usageArgs],{cwd,env,signal,timeout:10000,maxBytes:65536});
   if(result.code!==0)throw invalid();
   snapshot=parseAccountUsage(result.stdout,now());ok=true;
  }finally{await rm(cwd,{recursive:true,force:true})}
 }
 function read():Promise<ClaudeAccountUsage>{
  if(pending)return pending;
  if(lastAttempt!==null&&now()-lastAttempt<60000)return Promise.resolve(current());
  lastAttempt=now();
  pending=query().catch(()=>{ok=false}).then(current).finally(()=>{pending=undefined});
  return pending;
 }
 return {read};
}
