import {isGithubConfigRequest,isChatConfigRequest,isPstackConfigRequest,type GithubConfigRequest,type ChatConfigRequest,type PstackConfigRequest,type Integrations,type Health,type RepositoryList,type RepositoryOptions} from '@agent/contracts';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {repoOk,branchOk,shaOk,chatUrl} from '../domain/integration-policy.js';

export interface IntegrationOptions {
 gh?:(args:string[])=>unknown|Promise<unknown>;
 fetchLocal?:typeof fetch;
 mcpMode?:'legacy'|'multi-agent';
}
export interface IntegrationStore {
 get(id:string):Integrations;
 identity():Promise<{login:string}>;
 repositories():Promise<RepositoryList>;
 options(repository:string):Promise<RepositoryOptions>;
 configureGithub(id:string,data:GithubConfigRequest):Promise<Integrations>;
 configureChat(id:string,data:ChatConfigRequest):Integrations;
 configurePstack(id:string,data:PstackConfigRequest):Integrations;
 health():Promise<Health>;
}
type Dict=Record<string,unknown>;
function fail(m:string):never{throw Error(m)}
const record=(v:unknown):Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Dict:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:fail('Respuesta GitHub inesperada');
const exec=promisify(execFile);
const ghDefault=async(args:string[]):Promise<unknown>=>JSON.parse((await exec('gh',args,{timeout:20000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'}})).stdout);
function permissions(raw:unknown){
 const p=record(raw);return {pull:!!p.pull,push:!!p.push,admin:!!p.admin};
}
export function createIntegrationOperations({gh=ghDefault,fetchLocal=fetch,mcpMode='legacy'}:IntegrationOptions={}){
 async function identity():Promise<{login:string}>{
  const r=record(await gh(['api','user']));
  if(typeof r.login!=='string')fail('No se pudo comprobar sesión GitHub');
  return {login:r.login};
 }
 async function repositories():Promise<RepositoryList>{
  const user=await identity();
  const pages=arr(await gh(['api','user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member']));
  const repositories:RepositoryList['repositories']=[];
  for(const item of pages){
   const r=record(item);if(!repoOk(r.full_name))continue;
   if(typeof r.default_branch!=='string')fail('Respuesta GitHub inesperada');
   repositories.push({name:r.full_name,private:!!r.private,archived:!!r.archived,defaultBranch:r.default_branch,permissions:permissions(r.permissions)});
  }
  return {user,repositories,limit:100};
 }
 async function options(repo:string):Promise<RepositoryOptions>{
  if(!repoOk(repo))fail('Repositorio inválido');
  const r=record(await gh(['api','repos/'+repo])),p=permissions(r.permissions);
  if(typeof r.full_name!=='string'||r.full_name.toLowerCase()!==repo.toLowerCase()||!p.pull||r.archived)fail('Repositorio no disponible para lectura');
  if(typeof r.default_branch!=='string')fail('Respuesta GitHub inesperada');
  const [rawBranches,rawWorkflows]=await Promise.all([gh(['api','repos/'+repo+'/branches?per_page=100']),gh(['api','repos/'+repo+'/actions/workflows?per_page=100'])]);
  const branches:RepositoryOptions['branches']=[],workflows:RepositoryOptions['workflows']=[];
  for(const item of arr(rawBranches)){
   const b=record(item),commit=record(b.commit);
   if(branchOk(b.name)&&shaOk(commit.sha))branches.push({name:b.name,sha:commit.sha,protected:!!b.protected});
  }
  for(const item of arr(record(rawWorkflows).workflows)){
   const w=record(item);
   if(typeof w.id!=='number'||!Number.isSafeInteger(w.id)||w.state!=='active')continue;
   if(typeof w.name!=='string'||typeof w.path!=='string')fail('Respuesta GitHub inesperada');
   workflows.push({id:w.id,name:w.name,path:w.path});
  }
  return {repository:r.full_name,defaultBranch:r.default_branch,permissions:p,branches,workflows,limit:100};
 }
 async function resolveGithub(data:GithubConfigRequest):Promise<NonNullable<Integrations['github']>>{
  if(!isGithubConfigRequest(data)||!repoOk(data.repository)||!branchOk(data.branch)||!Number.isSafeInteger(data.workflowId)||data.workflowId<=0)fail('Selección GitHub inválida');
  const o=await options(data.repository);
  const b=o.branches.find(x=>x.name===data.branch),w=o.workflows.find(x=>x.id===data.workflowId);
  if(!b||!w)fail('Rama o workflow no disponible');
  const user=await identity();
  return {repository:o.repository,branch:b.name,baseSha:b.sha,branchProtected:b.protected,workflow:w,permissions:o.permissions,login:user.login,checkedAt:new Date().toISOString()};
 }
 function resolveChat(data:ChatConfigRequest):NonNullable<Integrations['chat']>{
  if(!isChatConfigRequest(data))fail('Configuración inválida');
  return {url:data.url.trim()===''?'':chatUrl(data.url),configuredAt:new Date().toISOString()};
 }
 function resolvePstack(data:PstackConfigRequest):NonNullable<Integrations['pstack']>{
  if(!isPstackConfigRequest(data)||!repoOk(data.repository)||!branchOk(data.ref))fail('Referencia Pstack inválida');
  return {repository:data.repository,ref:data.ref,configuredAt:new Date().toISOString()};
 }
 async function health():Promise<Health>{
  let mcp=false,tunnel:string|null=null;
  try{
   const r=await fetchLocal('http://127.0.0.1:8787/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}}),signal:AbortSignal.timeout(3000)});
   const j=record(await r.json()),tools=record(j.result).tools;
   const names=new Set(Array.isArray(tools)?tools.map(t=>record(t).name):[]);
   const required=mcpMode==='multi-agent'?['bind_multi_agent_v90','dispatch_multi_agent_activity_v90','get_multi_agent_status_v90','stop_multi_agent_v90','open_project_workspace_v81','get_unified_plan_context_v81','submit_unified_plan_v81']:['get_repair_v62'];
   mcp=r.ok&&required.every(name=>names.has(name))&&(mcpMode!=='multi-agent'||!['get_repair_v62','get_multi_agent_activity_v90','start_unified_execution_v81','resume_unified_execution_v81','get_unified_next_activity_v81'].some(name=>names.has(name)));
  }catch{}
  try{
   const r=await fetchLocal('http://127.0.0.1:4040/api/tunnels',{signal:AbortSignal.timeout(3000)});
   const j=record(await r.json());
   for(const item of arr(j.tunnels)){
    const t=record(item),addr=record(t.config).addr;
    if(r.ok&&typeof t.public_url==='string'&&typeof addr==='string'&&/^https:\/\/[A-Za-z0-9.-]+$/.test(t.public_url)&&/^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1):8787\/?$/.test(addr)){
     tunnel=t.public_url+'/mcp';break;
    }
   }
  }catch{}
  return {mcpLocal:mcp,tunnelUrl:tunnel,chatCommunication:'NOT_VERIFIED',checkedAt:new Date().toISOString()};
 }
 return {identity,repositories,options,resolveGithub,resolveChat,resolvePstack,health};
}
