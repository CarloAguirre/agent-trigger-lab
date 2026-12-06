import {isProjectImportRequest,isGithubConfigRequest,isChatConfigRequest,isPstackConfigRequest} from '@agent/contracts';
import type {ApiRequest,ProjectSummary,ProjectDetail,Integrations,Health,RepositoryList,RepositoryOptions,PlannerResponse,PlanningChannelResponse,PlanReview} from '@agent/contracts';
const KEY='agent-control-session';
const valid=(s:string)=>/^[a-f0-9]{64}$/.test(s);
let session=location.hash.slice(1)||sessionStorage.getItem(KEY)||'';
if(valid(session)){sessionStorage.setItem(KEY,session);if(location.hash)history.replaceState(null,'',location.pathname);}
else session='';
export function hasSession(){return valid(session)}
export function setSession(token:string){if(!valid(token))throw Error('El código de sesión debe contener 64 caracteres hexadecimales');session=token;sessionStorage.setItem(KEY,token)}
export function clearSession(){session='';sessionStorage.removeItem(KEY)}
export async function api(path:'projects'):Promise<{projects:ProjectSummary[]}>;
export async function api(path:'projects/import',data:import('@agent/contracts').ProjectImportRequest):Promise<{project:ProjectSummary}>;
export async function api(path:`projects/${string}/integrations/health`):Promise<Health>;
export async function api(path:`projects/${string}/integrations/repositories`):Promise<RepositoryList>;
export async function api(path:`projects/${string}/integrations/options`,data:import('@agent/contracts').RepositoryOptionsRequest):Promise<RepositoryOptions>;
export async function api(path:`projects/${string}/integrations`):Promise<Integrations>;
export async function api(path:`projects/${string}/integrations/github`,data:import('@agent/contracts').GithubConfigRequest):Promise<Integrations>;
export async function api(path:`projects/${string}/integrations/chat`,data:import('@agent/contracts').ChatConfigRequest):Promise<Integrations>;
export async function api(path:`projects/${string}/integrations/pstack`,data:import('@agent/contracts').PstackConfigRequest):Promise<Integrations>;
export async function api(path:`projects/${string}/planner`):Promise<PlannerResponse>;
export async function api(path:`projects/${string}/planner/context`,data:Record<string,never>):Promise<PlannerResponse>;
export async function api(path:`projects/${string}/planner/approve`,data:PlanReview):Promise<PlannerResponse>;
export async function api(path:`projects/${string}/planning-channel/${'dispatch'|'sync'|'cancel'}`,data:Record<string,never>):Promise<PlanningChannelResponse>;
export async function api(path:`projects/${string}`):Promise<ProjectDetail>;
export async function api<T=unknown>(path:string,data?:ApiRequest):Promise<T>;
export async function api(path:string,data?:ApiRequest):Promise<unknown>{return request(path,data)}
// Manual proposals are untrusted JSON. Preserve the original shape/order;
// the authenticated backend performs exact validation and computes the hash.
export function submitPlannerProposal(path:`projects/${string}/planner/proposal`,data:unknown):Promise<PlannerResponse>{
 return request<PlannerResponse>(path,data);
}
async function request<T=unknown>(path:string,data?:unknown):Promise<T>{
 if(path==='projects/import'&&!isProjectImportRequest(data))throw Error('Solicitud de importación inválida');
 if(path.endsWith('/integrations/github')&&!isGithubConfigRequest(data))throw Error('Selección GitHub inválida');
 if(path.endsWith('/integrations/chat')&&!isChatConfigRequest(data))throw Error('Configuración ChatGPT inválida');
 if(path.endsWith('/integrations/pstack')&&!isPstackConfigRequest(data))throw Error('Configuración Pstack inválida');
 const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+session,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 if(r.status===401){clearSession();window.dispatchEvent(new Event('agent-session-expired'));throw Error('Sesión local inválida o expirada')}
 const j=await r.json();if(!r.ok)throw Error(j.error||'HTTP '+r.status);return j;
}
export const hh=(x:number)=>Number(x||0).toLocaleString('es-CL',{maximumFractionDigits:2});
export async function readWorkbook(file:File){if(!file||!file.name.toLowerCase().endsWith('.xlsx')||file.size>8*1024*1024)throw Error('Selecciona un XLSX de hasta 8 MB');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary)}
