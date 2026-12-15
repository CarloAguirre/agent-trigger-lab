import {validPaths} from '@agent/contracts';
import {record} from '../../shared/security/tickets.mjs';
import {pstackInstruction} from '../methodology/pstack.mjs';
import {runCommand,userEnvironment,type Command} from './process.mjs';

export const proposalSchema={type:'object',properties:{contextHash:{type:'string'},activities:{type:'array',items:{type:'object',properties:{id:{type:'string'},mode:{type:'string',enum:['AGENT','HUMAN','MIXED','EXTERNAL']},objective:{type:'string'},dependencies:{type:'array',items:{type:'string'}},acceptance:{type:'array',items:{type:'string'}},validation:{type:'string'},blockers:{type:'array',items:{type:'string'}},principles:{type:'array',items:{type:'string'}},paths:{type:'array',items:{type:'string'}}},required:['id','mode','objective','dependencies','acceptance','validation','blockers','principles','paths'],additionalProperties:false}}},required:['contextHash','activities'],additionalProperties:false};
export function claudeArguments(paths:string[],planning:boolean){
 if(planning?paths.length!==0:!validPaths(paths))throw Error('Invalid Claude write scope');
 const tools=['Read','Glob','Grep',...(planning?[]:['Edit','Write'])];
 // Only the operator's explicitly approved activity paths are pre-authorized.
 // The host retains normal permission checks. No Bash, Git, subagent or unsafe mode.
 const allow=['Read','Glob','Grep','mcp__acc_pstack__get_pstack_catalog_v83','mcp__acc_pstack__get_pstack_document_v83',...paths.flatMap(p=>['Edit(./'+p+')','Write(./'+p+')'])];
 const config={mcpServers:{acc_pstack:{type:'http',url:'http://127.0.0.1:8787/pstack'}}};
 const settings={permissions:{deny:['Bash','PowerShell','Read(./.env)','Read(./.env.*)','Read(./**/.env)','Read(./**/.env.*)','Read(./**/.git/**)','Read(./**/secrets/**)','Read(./**/credentials/**)']}};
 return ['--print','--output-format','json','--permission-mode','default','--max-turns','24','--tools',tools.join(','),'--allowedTools',allow.join(','),'--strict-mcp-config','--mcp-config',JSON.stringify(config),'--setting-sources','user','--settings',JSON.stringify(settings),...(planning?['--json-schema',JSON.stringify(proposalSchema)]:[])];
}
export function parseClaudeOutput(stdout:string,planning:boolean):unknown{
 const data=record(JSON.parse(stdout));
 if(data.type!=='result'||data.subtype!=='success'||data.is_error!==false||Array.isArray(data.permission_denials)&&data.permission_denials.length>0)throw Error('Claude execution not confirmed or permissions denied');
 if(planning){
  if(data.structured_output!==undefined)return data.structured_output;
  if(typeof data.result!=='string')throw Error('Claude returned no structured plan');
  return JSON.parse(data.result);
 }
 if(typeof data.result!=='string')throw Error('Claude returned no result');
 return data.result;
}
export function createClaudeCli(file:string,command:Command=runCommand){
 return async function run({cwd,paths,planning=false,prompt,signal,deadline}:{cwd:string;paths:string[];planning?:boolean;prompt:string;signal:AbortSignal;deadline:number}){
  const time=Math.min(240000,deadline-Date.now());if(time<=0||signal.aborted)throw Error('Claude authorization expired');
  const r=await command(file,claudeArguments(paths,planning),{cwd,env:userEnvironment(),signal,timeout:time,input:pstackInstruction+'\n\n'+prompt,maxBytes:1500000});
  if(r.code!==0)throw Error('Claude Code returned a nonzero exit code; check authentication and permissions');
  return parseClaudeOutput(r.stdout,planning);
 };
}
