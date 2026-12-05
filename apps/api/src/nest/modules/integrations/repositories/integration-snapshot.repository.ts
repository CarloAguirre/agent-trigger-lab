import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {isDeepStrictEqual} from 'node:util';
import {DataSource,EntityManager} from 'typeorm';
import type {Integrations} from '@agent/contracts';
import {ProjectIntegrationEntity} from '../entities/project-integration.entity.js';
import {chatUrl} from '../../../../../src/integrations.mjs';

type Dict=Record<string,unknown>;
const object=(v:unknown):v is Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Dict=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const string=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const repository=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(v)&&!v.endsWith('/.')&&!v.endsWith('/..');
export function validateIntegrationSnapshot(value:Integrations){
 if(!object(value)||Object.keys(value).some(k=>!['github','chat','pstack'].includes(k)))throw Error('Invalid integration snapshot');
 for(const key of Object.keys(value)){
  const v=value[key as keyof Integrations];
  if(key==='github'){
   if(!exact(v,['repository','branch','baseSha','branchProtected','workflow','permissions','login','checkedAt'])||
      !repository(v.repository)||!string(v.branch,250)||typeof v.baseSha!=='string'||!/^[a-f0-9]{40}$/.test(v.baseSha)||
      typeof v.branchProtected!=='boolean'||!exact(v.workflow,['id','name','path'])||typeof v.workflow.id!=='number'||!Number.isSafeInteger(v.workflow.id)||v.workflow.id<=0||
      !string(v.workflow.name,1000)||!string(v.workflow.path,1000)||!exact(v.permissions,['pull','push','admin'])||
      !Object.values(v.permissions).every(p=>typeof p==='boolean')||!string(v.login,1000)||!date(v.checkedAt))throw Error('Invalid GitHub snapshot');
  }else if(key==='chat'){
   if(!exact(v,['url','configuredAt'])||typeof v.url!=='string'||(v.url!==''&&chatUrl(v.url)!==v.url)||!date(v.configuredAt))throw Error('Invalid chat snapshot');
  }else if(!exact(v,['repository','ref','configuredAt'])||!repository(v.repository)||!string(v.ref,250)||!date(v.configuredAt))throw Error('Invalid Pstack snapshot');
 }
}

@Injectable()
export class IntegrationSnapshotRepository {
 constructor(@InjectDataSource() private readonly db:DataSource){}
 private async read(manager:EntityManager,projectId:string):Promise<Integrations|null>{
  const row=await manager.findOneBy(ProjectIntegrationEntity,{projectId});
  return row?{...(row.github?{github:row.github}:{}),...(row.chat?{chat:row.chat}:{}),...(row.pstack?{pstack:row.pstack}:{})}:null;
 }
 get(projectId:string){return this.read(this.db.manager,projectId);}
 saveSnapshot(projectId:string,value:Integrations):Promise<'inserted'|'unchanged'>{
  return this.db.transaction(manager=>this.saveSnapshotInTransaction(manager,projectId,value));
 }
 async saveSnapshotInTransaction(manager:EntityManager,projectId:string,value:Integrations):Promise<'inserted'|'unchanged'>{
  if(manager.connection!==this.db||!manager.queryRunner?.isTransactionActive)throw Error('Active repository transaction required');
  validateIntegrationSnapshot(value);
   await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['acc-integration:'+projectId]);
   const existing=await this.read(manager,projectId);
   if(existing!==null){
    if(!isDeepStrictEqual(existing,value))throw Error('Existing integration snapshot differs; no overwrite');
    return 'unchanged';
   }
   await manager.insert(ProjectIntegrationEntity,{projectId,github:value.github??null,chat:value.chat??null,pstack:value.pstack??null});
   if(!isDeepStrictEqual(await this.read(manager,projectId),value))throw Error('Integration snapshot mismatch');
   return 'inserted';
 }
}
