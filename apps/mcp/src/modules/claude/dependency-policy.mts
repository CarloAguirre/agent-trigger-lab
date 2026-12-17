import {isDeepStrictEqual} from 'node:util';
import {lstat,readFile} from 'node:fs/promises';
import {join} from 'node:path';
export const dependencyManifest=(path:string)=>/^(?:package\.json|(?:apps|packages)\/[A-Za-z0-9_.-]+\/package\.json)$/.test(path);
const groups=['dependencies','devDependencies'] as const;
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid project dependency manifest');return v as Record<string,unknown>};
export function verifyDependencyManifest(before:string,after:string){
 const old=object(JSON.parse(before)),next=object(JSON.parse(after));
 const structural=(v:Record<string,unknown>)=>Object.fromEntries(Object.entries(v).filter(([k])=>!groups.some(x=>x===k)));
 if(!isDeepStrictEqual(structural(old),structural(next)))throw Error('PostgreSQL profile permits dependency changes only in package manifests');
 for(const k of groups){
  const a=object(old[k]??{}),b=object(next[k]??{});
  for(const [name,version] of Object.entries(b)){
   if(a[name]===version)continue;
   if(!/^(?:@[a-z0-9][a-z0-9_.-]*\/)?[a-z0-9][a-z0-9_.-]*$/.test(name)||typeof version!=='string'||! /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(version))throw Error('Project dependency must use an exact registry version');
  }
 }
}
export async function verifyChangedManifests(root:string,base:string,paths:string[],git:(args:string[])=>Promise<string>){
 const manifests=paths.filter(p=>p.endsWith('/package.json')||p==='package.json');
 for(const path of manifests){
  if(!dependencyManifest(path))throw Error('Invalid project dependency manifest path');
  const st=await lstat(join(root,path));if(!st.isFile()||st.isSymbolicLink()||st.size>128*1024)throw Error('Invalid project dependency manifest');
  verifyDependencyManifest(await git(['show',base+':'+path]),await readFile(join(root,path),'utf8'));
 }
 return manifests;
}
