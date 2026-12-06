import test from 'node:test';
import assert from 'node:assert/strict';
import {portableLockIssues} from '../scripts/check-portable-lock.mjs';

function fixture(){
 const packages={};
 for(const [name,variants] of [
  ['esbuild',['@esbuild/linux-x64','@esbuild/win32-x64','@esbuild/darwin-arm64']],
  ['rollup',['@rollup/rollup-linux-x64-gnu','@rollup/rollup-win32-x64-msvc','@rollup/rollup-darwin-arm64']]
 ]){
  packages['node_modules/'+name]={optionalDependencies:Object.fromEntries(variants.map(key=>[key,'1.2.3']))};
  for(const key of variants)packages['node_modules/'+key]={version:'1.2.3',integrity:'fixture-integrity'};
 }
 return {lockfileVersion:3,packages};
}
test('portable lock guard accepts native variants at exact locked versions and supports nested resolution',()=>{
 const lock=fixture();
 lock.packages['node_modules/esbuild/node_modules/@esbuild/linux-x64']=lock.packages['node_modules/@esbuild/linux-x64'];
 delete lock.packages['node_modules/@esbuild/linux-x64'];
 assert.deepEqual(portableLockIssues(lock),[]);
});
test('portable lock guard rejects incomplete, inconsistent and unsupported lockfiles',()=>{
 const lock=fixture();
 delete lock.packages['node_modules/@esbuild/linux-x64'];
 lock.packages['node_modules/@rollup/rollup-linux-x64-gnu'].version='0.0.1';
 delete lock.packages['node_modules/@rollup/rollup-win32-x64-msvc'].integrity;
 const issues=portableLockIssues(lock);
 assert.ok(issues.some(x=>x.includes('missing @esbuild/linux-x64')));
 assert.ok(issues.some(x=>x.includes('expected 1.2.3')));
 assert.ok(issues.some(x=>x.includes('missing integrity')));
 assert.ok(portableLockIssues({lockfileVersion:2}).length);
 delete lock.packages['node_modules/rollup'].optionalDependencies['@rollup/rollup-linux-x64-gnu'];
 assert.ok(portableLockIssues(lock).some(x=>x.includes('missing Linux/Windows')));
});
