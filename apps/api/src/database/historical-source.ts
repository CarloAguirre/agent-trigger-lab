import {createHash,randomUUID} from 'node:crypto';
import {lstatSync,readdirSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import type {ProjectDetail,Integrations,PlannerState,RunnerState} from '@agent/contracts';

const stores=['projects-v64','integrations-v65','planner-v66','runner-v7','runner-v68'] as const;
type Store=typeof stores[number];
const limits:Record<Store,number>={'projects-v64':32*1024*1024,'integrations-v65':512*1024,'planner-v66':512*1024,'runner-v7':8*1024*1024,'runner-v68':8*1024*1024};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hash=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
type SourceFile={store:Store;id:string;bytes:Buffer;sha256:string;value:Record<string,unknown>};
export interface HistoricalProject {project:ProjectDetail;integrations?:Integrations;planner?:PlannerState;runners:RunnerState[]}
export interface HistoricalInventory {root:string;digest:string;files:SourceFile[];projects:HistoricalProject[]}
export class HistoricalImportError extends Error {}

function stat(path:string,optional=false){
 try{return lstatSync(path);}catch(error:unknown){
  if(optional&&error instanceof Error&&'code' in error&&error.code==='ENOENT')return null;
  throw new HistoricalImportError('Unable to read historical source');
 }
}
export function inspectHistoricalSource(root:string,allowEmpty=false):HistoricalInventory{
 root=resolve(root);
 const rootStat=stat(root);
 if(!rootStat?.isDirectory()||rootStat.isSymbolicLink())throw new HistoricalImportError('Invalid historical source directory');
 const files:SourceFile[]=[];let total=0;
 for(const store of stores){
  const dir=join(root,store),dirStat=stat(dir,true);
  if(!dirStat)continue;
  if(!dirStat.isDirectory()||dirStat.isSymbolicLink())throw new HistoricalImportError('Invalid source store: '+store);
  for(const name of readdirSync(dir).sort()){
   const id=name.slice(0,-5);
   if(!name.endsWith('.json')||!uuid.test(id))throw new HistoricalImportError('Unexpected file in '+store+'; inspect offline');
   const path=join(dir,name),s=stat(path);
   if(!s?.isFile()||s.isSymbolicLink()||s.size>limits[store])throw new HistoricalImportError('Invalid source file: '+store+'/'+id);
   const bytes=readFileSync(path);total+=bytes.length;
   if(bytes.length>limits[store]||total>128*1024*1024||files.length>=5000)throw new HistoricalImportError('Historical inventory exceeds limit');
   let value:unknown;
   try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new HistoricalImportError('Invalid JSON: '+store+'/'+id);}
   if(!value||typeof value!=='object'||Array.isArray(value))throw new HistoricalImportError('Invalid record: '+store+'/'+id);
   files.push({store,id,bytes,sha256:hash(bytes),value:value as Record<string,unknown>});
  }
 }
 const groups=new Map<string,HistoricalProject>();
 for(const file of files){
  if(file.store!=='projects-v64')continue;
  if(file.value.id!==file.id)throw new HistoricalImportError('Project identity mismatch: '+file.id);
  groups.set(file.id,{project:file.value as unknown as ProjectDetail,runners:[]});
 }
 for(const file of files){
  if(file.store==='projects-v64')continue;
  const group=groups.get(file.id);
  if(!group)throw new HistoricalImportError('Orphan historical record: '+file.store+'/'+file.id);
  if(file.store==='integrations-v65')group.integrations=file.value as Integrations;
  else if(file.store==='planner-v66'){
   const p=file.value as unknown as PlannerState;
   if(p.context?.projectId!==file.id)throw new HistoricalImportError('Planner identity mismatch: '+file.id);
   group.planner=p;
  }else{
   const r=file.value as unknown as RunnerState;
   if(r.projectId!==file.id||(file.store==='runner-v7'?r.schema!==2:r.schema!==undefined))throw new HistoricalImportError('Runner identity mismatch: '+file.id);
   if(['PREPARING','WAITING_COMMIT','WAITING_CI'].includes(r.phase))throw new HistoricalImportError('Active historical runner; stop and reconcile first: '+file.id);
   group.runners.push(r);
  }
 }
 if(!groups.size&&!allowEmpty)throw new HistoricalImportError('No project snapshots found');
 const manifest=files.map(({store,id,sha256,bytes})=>({store,id,sha256,size:bytes.length}));
 return {root,digest:hash(JSON.stringify(manifest)),files,projects:[...groups.values()]};
}
export function assertUnchanged(inventory:HistoricalInventory,allowEmpty=false){
 if(inspectHistoricalSource(inventory.root,allowEmpty).digest!==inventory.digest)throw new HistoricalImportError('Historical source changed; repeat diagnostic');
}
export function backupHistoricalSource(inventory:HistoricalInventory):string{
 // Keep backups under the local state directory, not the repository. Never copy
 // other legacy stores, runtime tokens, environment files or arbitrary paths.
 const parent=join(inventory.root,'migration-backups');
 mkdirSync(parent,{recursive:true,mode:0o700});
 const s=stat(parent);
 if(!s?.isDirectory()||s.isSymbolicLink())throw new HistoricalImportError('Invalid backup directory');
 const target=join(parent,'import-'+randomUUID());
 mkdirSync(target,{mode:0o700});
 for(const store of stores)mkdirSync(join(target,store),{mode:0o700});
 for(const f of inventory.files){
  const path=join(target,f.store,f.id+'.json');
  writeFileSync(path,f.bytes,{flag:'wx',mode:0o600});
  if(hash(readFileSync(path))!==f.sha256)throw new HistoricalImportError('Backup verification failed');
 }
 writeFileSync(join(target,'manifest.json'),JSON.stringify({schema:1,digest:inventory.digest,files:inventory.files.map(({store,id,sha256,bytes})=>({store,id,sha256,size:bytes.length}))},null,2),{flag:'wx',mode:0o600});
 return target;
}
