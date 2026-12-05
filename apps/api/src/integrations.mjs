import {isGithubConfigRequest,isChatConfigRequest,isPstackConfigRequest} from '@agent/contracts';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const exec=promisify(execFile);
const repoOk=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(x)&&!x.endsWith('/.')&&!x.endsWith('/..');
const idOk=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const branchOk=x=>typeof x==='string'&&x.length<=250&&x.length>0&&!x.startsWith('-')&&!/[\x00-\x20~^:?*\[\\]/.test(x)&&!x.includes('..')&&!x.includes('@{')&&!x.endsWith('/')&&!x.endsWith('.');
const shaOk=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=m=>{throw Error(m)};
const ghDefault=async args=>JSON.parse((await exec('gh',args,{timeout:20000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'}})).stdout);
const arr=x=>Array.isArray(x)?x:fail('Respuesta GitHub inesperada');
export function chatUrl(raw){
 if(typeof raw!=='string'||raw.length>500)fail('URL de conversación inválida');
 const u=new URL(raw);
 if(u.origin!=='https://chatgpt.com'||u.username||u.password||u.search||u.hash||!/^\/(?:g\/g-[A-Za-z0-9_-]+\/)?c\/[A-Za-z0-9-]{10,100}\/?$/.test(u.pathname))fail('Usa la URL de una conversación de chatgpt.com');
 return u.origin+u.pathname.replace(/\/$/,'');
}
export function createIntegrationOperations({gh=ghDefault,fetchLocal=fetch}={}){
 async function identity(){const r=await gh(['api','user']);if(typeof r.login!=='string')fail('No se pudo comprobar sesión GitHub');return {login:r.login}}
 async function repositories(){
 const user=await identity();const pages=arr(await gh(['api','user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member']));
 return {user,repositories:pages.filter(r=>repoOk(r.full_name)).map(r=>({name:r.full_name,private:!!r.private,archived:!!r.archived,defaultBranch:r.default_branch,permissions:{pull:!!r.permissions?.pull,push:!!r.permissions?.push,admin:!!r.permissions?.admin}})),limit:100};
 }
 async function options(repo){
 if(!repoOk(repo))fail('Repositorio inválido');
 const r=await gh(['api','repos/'+repo]);
 if(r.full_name?.toLowerCase()!==repo.toLowerCase()||!r.permissions?.pull||r.archived)fail('Repositorio no disponible para lectura');
 const [branches,workflows]=await Promise.all([gh(['api','repos/'+repo+'/branches?per_page=100']),gh(['api','repos/'+repo+'/actions/workflows?per_page=100'])]);
 return {repository:r.full_name,defaultBranch:r.default_branch,permissions:{pull:true,push:!!r.permissions.push,admin:!!r.permissions.admin},branches:arr(branches).filter(b=>branchOk(b.name)&&shaOk(b.commit?.sha)).map(b=>({name:b.name,sha:b.commit.sha,protected:!!b.protected})),workflows:arr(workflows.workflows).filter(w=>Number.isSafeInteger(w.id)&&w.state==='active').map(w=>({id:w.id,name:w.name,path:w.path})),limit:100};
 }
 async function resolveGithub(data){
 if(!isGithubConfigRequest(data)||!repoOk(data.repository)||!branchOk(data.branch)||!Number.isSafeInteger(data.workflowId)||data.workflowId<=0)fail('Selección GitHub inválida');
 const o=await options(data.repository);
 const b=o.branches.find(x=>x.name===data.branch),w=o.workflows.find(x=>x.id===data.workflowId);
 if(!b||!w)fail('Rama o workflow no disponible');
 const user=await identity();
 return {repository:o.repository,branch:b.name,baseSha:b.sha,branchProtected:b.protected,workflow:w,permissions:o.permissions,login:user.login,checkedAt:new Date().toISOString()};
 }
 function resolveChat(data){if(!isChatConfigRequest(data))fail('Configuración inválida');return {url:data.url.trim()===''?'':chatUrl(data.url),configuredAt:new Date().toISOString()}}
 function resolvePstack(data){if(!isPstackConfigRequest(data)||!repoOk(data.repository)||!branchOk(data.ref))fail('Referencia Pstack inválida');return {repository:data.repository,ref:data.ref,configuredAt:new Date().toISOString()}}
 async function health(){
 let mcp=false,tunnel=null;
 try{const r=await fetchLocal('http://127.0.0.1:8787/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}}),signal:AbortSignal.timeout(3000)});const j=await r.json();mcp=r.ok&&Array.isArray(j.result?.tools)&&j.result.tools.some(t=>t.name==='get_repair_v62')}catch{}
 try{const r=await fetchLocal('http://127.0.0.1:4040/api/tunnels',{signal:AbortSignal.timeout(3000)});const j=await r.json();const t=arr(j.tunnels).find(t=>/^https:\/\/[A-Za-z0-9.-]+$/.test(t.public_url||'')&&/^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1):8787\/?$/.test(t.config?.addr||''));if(r.ok&&t)tunnel=t.public_url+'/mcp'}catch{}
 return {mcpLocal:mcp,tunnelUrl:tunnel,chatCommunication:'NOT_VERIFIED',checkedAt:new Date().toISOString()};
 }
 return {identity,repositories,options,resolveGithub,resolveChat,resolvePstack,health};
}
export function createIntegrations(root,options={}){
 const dir=join(root,'integrations-v65');
 const path=id=>{if(!idOk(id))fail('Proyecto inválido');return join(dir,id+'.json')};
 function get(id){try{return JSON.parse(readFileSync(path(id),'utf8'))}catch(e){if(e.code==='ENOENT')return {};throw e}}
 function put(id,key,value){const target=path(id);const data={...get(id),[key]:value};mkdirSync(dir,{recursive:true,mode:0o700});const tmp=target+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600,flag:'wx'});renameSync(tmp,target);return data}
 const ops=createIntegrationOperations(options);
 async function configureGithub(id,data){return put(id,'github',await ops.resolveGithub(data))}
 function configureChat(id,data){return put(id,'chat',ops.resolveChat(data))}
 function configurePstack(id,data){return put(id,'pstack',ops.resolvePstack(data))}
 return {get,identity:ops.identity,repositories:ops.repositories,options:ops.options,configureGithub,configureChat,configurePstack,health:ops.health};
}
