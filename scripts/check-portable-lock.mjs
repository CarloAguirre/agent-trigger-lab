import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function portableLockIssues(lock){
 const issues=[];
 if(lock?.lockfileVersion!==3||!lock.packages||typeof lock.packages!=='object')return ['Expected npm lockfileVersion 3 with packages'];
 const packages=lock.packages;
 for(const [name,prefix,linux,windows] of [
  ['esbuild','@esbuild/','@esbuild/linux-x64','@esbuild/win32-x64'],
  ['rollup','@rollup/','@rollup/rollup-linux-x64-gnu','@rollup/rollup-win32-x64-msvc']
 ]){
  const entry=packages['node_modules/'+name];
  const variants=Object.entries(entry?.optionalDependencies??{}).filter(([key])=>key.startsWith(prefix));
  if(!variants.some(([key])=>key===linux)||!variants.some(([key])=>key===windows)){
   issues.push(name+': missing Linux/Windows optional dependency declarations');
   continue;
  }
  for(const [key,expected] of variants){
   const actual=packages['node_modules/'+name+'/node_modules/'+key]??packages['node_modules/'+key];
   if(!actual){issues.push(name+': missing '+key);continue;}
   if(actual.version!==expected)issues.push(name+': '+key+' expected '+expected+', got '+actual.version);
   if(!actual.integrity)issues.push(name+': '+key+' missing integrity');
  }
 }
 return issues;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const path=process.argv[2]??'package-lock.json';
  const lock=JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
  const issues=portableLockIssues(lock);
  if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}
  else console.log('Portable lockfile: esbuild and Rollup native variants present with matching versions and integrity.');
 }catch(error){console.error('Lockfile verification failed: '+error.message);process.exitCode=1;}
}
