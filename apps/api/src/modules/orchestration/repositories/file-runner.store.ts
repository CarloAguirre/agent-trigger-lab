import {isDeepStrictEqual} from 'node:util';
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import type {RunnerState} from '@agent/contracts';
import type {AsyncRunnerStore} from '../ports/runner-ports.js';
import {isProjectId} from '../../../../../../packages/contracts/src/project-policy.mjs';
function fail(message:string):never{throw Error(message)}
// Historical compatibility adapter; activated runtime uses PostgreSQL.
export function createFileRunnerStore(root:string,engine:1|2=2):AsyncRunnerStore{
 if(engine!==1&&engine!==2)fail('Motor inválido');
 const dir=join(root,engine===1?'runner-v68':'runner-v7');
 const path=(id:string)=>{if(!isProjectId(id))fail('Proyecto inválido');return join(dir,id+'.json')};
 function read(id:string):RunnerState|null{
  try{return JSON.parse(readFileSync(path(id),'utf8')) as RunnerState}
  catch(e){if(e instanceof Error&&'code' in e&&e.code==='ENOENT')return null;throw e}
 }
 return {read:async id=>read(id),write:async(previous,next)=>{
  if(!isDeepStrictEqual(read(next.projectId),previous))fail('Estado de ejecución cambió');
  mkdirSync(dir,{recursive:true,mode:0o700});const p=path(next.projectId),tmp=p+'.'+randomUUID()+'.tmp';
  writeFileSync(tmp,JSON.stringify(next,null,2),{mode:0o600,flag:'wx'});renameSync(tmp,p);return next;
 }};
}
