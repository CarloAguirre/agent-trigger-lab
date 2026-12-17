import {isDeepStrictEqual} from 'node:util';
import {lstat,readFile} from 'node:fs/promises';
import {join} from 'node:path';
export const dependencyManifest=(path:string)=>/^(?:package\.json|(?:apps|packages)\/[A-Za-z0-9_.-]+\/package\.json)$/.test(path);
const groups=['dependencies','devDependencies'] as const;
const invalid=()=>Error('PostgreSQL profile permits only dependency changes and verified additive test scripts in package manifests');
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid project dependency manifest');return v as Record<string,unknown>};
const exactVersion=(v:unknown)=>typeof v==='string'&&/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(v);
const safeName=(v:unknown):v is string=>typeof v==='string'&&/^(?:@[a-z0-9][a-z0-9_.-]*\/)?[a-z0-9][a-z0-9_.-]*$/.test(v);
type ScriptScope={path:string;webTestWorkspace?:string};
function verifyScripts(old:Record<string,unknown>,next:Record<string,unknown>,scope?:ScriptScope){
 if(isDeepStrictEqual(old.scripts,next.scripts))return;
 if(!scope)throw invalid();
 const a=object(old.scripts??{}),b=object(next.scripts??{});
 const omit=(v:Record<string,unknown>)=>Object.fromEntries(Object.entries(v).filter(([k])=>k!=='test'));
 if(!isDeepStrictEqual(omit(a),omit(b)))throw invalid();
 // Never introduce or replace lifecycle hooks, build, dev, or existing tests.
 if(scope.path==='apps/web/package.json'&&!Object.hasOwn(a,'test')&&b.test==='vitest run'&&exactVersion(object(next.devDependencies??{}).vitest)&&!Object.hasOwn(a,'pretest')&&!Object.hasOwn(a,'posttest'))return;
 // The only allowed root change is an exact append of the verified frontend
 // workspace's test command. Preserve every byte of the previous test chain.
 if(scope.path==='package.json'&&safeName(scope.webTestWorkspace)&&typeof a.test==='string'&&a.test.trim()===a.test&&a.test.length>0){
  const addition='npm run test -w '+scope.webTestWorkspace;
  if(!a.test.split(/\s*&&\s*/).includes(addition)&&b.test===a.test+' && '+addition)return;
 }
 throw invalid();
}
export function verifyDependencyManifest(before:string,after:string,scope?:ScriptScope){
 const old=object(JSON.parse(before)),next=object(JSON.parse(after));
 const structural=(v:Record<string,unknown>)=>Object.fromEntries(Object.entries(v).filter(([k])=>k!=='scripts'&&!groups.some(x=>x===k)));
 if(!isDeepStrictEqual(structural(old),structural(next)))throw invalid();
 verifyScripts(old,next,scope);
 for(const k of groups){
  const a=object(old[k]??{}),b=object(next[k]??{});
  for(const [name,version] of Object.entries(b)){
   if(a[name]===version)continue;
   if(!safeName(name)||!exactVersion(version))throw Error('Project dependency must use an exact registry version');
  }
 }
}
export async function verifyChangedManifests(root:string,base:string,paths:string[],git:(args:string[])=>Promise<string>){
 const manifests=paths.filter(p=>p.endsWith('/package.json')||p==='package.json');
 const data=new Map<string,{before:string;after:string}>();
 for(const path of manifests){
  if(!dependencyManifest(path))throw Error('Invalid project dependency manifest path');
  let file=root;const pieces=path.split('/');
  for(let i=0;i<pieces.length;i++){file=join(file,pieces[i]);const st=await lstat(file);if(st.isSymbolicLink()||(i===pieces.length-1?!st.isFile()||st.size>128*1024:!st.isDirectory()))throw Error('Invalid project dependency manifest');}
  data.set(path,{before:await git(['show',base+':'+path]),after:await readFile(file,'utf8')});
 }
 // Both manifests must belong to the exact changed (and previously checked
 // authorized) paths. Validate the web change first, and prove the workspace
 // name and membership are unchanged from the base. No arbitrary npm target.
 const web=data.get('apps/web/package.json'),top=data.get('package.json');
 let webTestWorkspace:string|undefined;
 if(web){
  verifyDependencyManifest(web.before,web.after,{path:'apps/web/package.json'});
  if(top){
   const prior=object(JSON.parse(web.before)),next=object(JSON.parse(web.after)),rootBefore=object(JSON.parse(top.before));
   const scripts=object(next.scripts??{}),workspace=rootBefore.workspaces;
   if(safeName(prior.name)&&prior.name===next.name&&!Object.hasOwn(object(prior.scripts??{}),'test')&&scripts.test==='vitest run'&&Array.isArray(workspace)&&workspace.some(w=>w==='apps/*'||w==='apps/web'))webTestWorkspace=prior.name;
  }
 }
 for(const [path,{before,after}] of data){if(path!=='apps/web/package.json')verifyDependencyManifest(before,after,{path,webTestWorkspace});}
 return manifests;
}
