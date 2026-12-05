// Historical adapter retained for compatibility; PostgreSQL is the activated runtime.
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import type {Integrations,GithubConfigRequest,ChatConfigRequest,PstackConfigRequest} from '@agent/contracts';
import {createIntegrationOperations,type IntegrationOptions,type IntegrationStore} from '../services/integration-operations.js';
const idOk=(x:string)=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
export function createIntegrations(root:string,options:IntegrationOptions={}):IntegrationStore{
 const dir=join(root,'integrations-v65');
 const path=(id:string)=>{if(!idOk(id))throw Error('Proyecto inválido');return join(dir,id+'.json')};
 function get(id:string):Integrations{
  try{return JSON.parse(readFileSync(path(id),'utf8')) as Integrations;}
  catch(e:unknown){if(e instanceof Error&&'code' in e&&e.code==='ENOENT')return {};throw e}
 }
 function put<K extends keyof Integrations>(id:string,key:K,value:NonNullable<Integrations[K]>):Integrations{
  const target=path(id),data={...get(id),[key]:value};
  mkdirSync(dir,{recursive:true,mode:0o700});const tmp=target+'.'+randomUUID()+'.tmp';
  writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600,flag:'wx'});renameSync(tmp,target);return data;
 }
 const ops=createIntegrationOperations(options);
 async function configureGithub(id:string,data:GithubConfigRequest){return put(id,'github',await ops.resolveGithub(data))}
 function configureChat(id:string,data:ChatConfigRequest){return put(id,'chat',ops.resolveChat(data))}
 function configurePstack(id:string,data:PstackConfigRequest){return put(id,'pstack',ops.resolvePstack(data))}
 return {get,identity:ops.identity,repositories:ops.repositories,options:ops.options,configureGithub,configureChat,configurePstack,health:ops.health};
}
