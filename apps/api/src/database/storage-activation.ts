import {lstatSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import type {DataSource} from 'typeorm';
import {StorageActivationEntity} from './entities/storage-activation.entity.js';

export interface ActivationMarker{
 schema:1;activationId:string;sourceDigest:string;
}
export const activationFilename='postgres-activation.json';
function valid(v:unknown):v is ActivationMarker{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const x=v as Record<string,unknown>;
 return Object.keys(x).length===3&&x.schema===1&&typeof x.activationId==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x.activationId)&&typeof x.sourceDigest==='string'&&/^[a-f0-9]{64}$/.test(x.sourceDigest);
}
export function readActivation(root:string):ActivationMarker|null{
 const path=join(root,activationFilename);
 try{
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1024)throw Error('Invalid activation marker');
  const value:unknown=JSON.parse(readFileSync(path,'utf8'));
  if(!valid(value))throw Error('Invalid activation marker');return value;
 }catch(e:unknown){if(e instanceof Error&&'code' in e&&e.code==='ENOENT')return null;throw Error('Invalid PostgreSQL activation marker; inspect offline');}
}
export function persistActivation(root:string,marker:ActivationMarker){
 if(!valid(marker))throw Error('Invalid activation marker');
 const old=readActivation(root);
 if(old){if(!isDeepStrictEqual(old,marker))throw Error('Different PostgreSQL activation marker');return;}
 // A partial marker is invalid (fail closed); never overwrite an existing marker.
 writeFileSync(join(root,activationFilename),JSON.stringify(marker,null,2)+'\n',{flag:'wx',mode:0o600,flush:true});
}
export async function assertActivated(db:DataSource,root:string){
 const local=readActivation(root),row=await db.manager.findOneBy(StorageActivationEntity,{id:1});
 if(!local||!row||local.activationId!==row.activationId||local.sourceDigest!==row.sourceDigest)throw Error('PostgreSQL activation missing or does not match this database');
}
