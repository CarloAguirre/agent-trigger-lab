import test from 'node:test';
import assert from 'node:assert/strict';
import * as features from '../apps/web/src/feature-flags.ts';
import * as launch from '../apps/web/src/launch-view.ts';
import * as legacyFeatures from '../apps/web/src/feature-flags.mjs';
import * as legacyLaunch from '../apps/web/src/launch-view.mjs';
import {readFileSync} from 'node:fs';
test('Typed frontend launch and feature policies retain historical export identity',()=>{
 for(const [typed,legacy] of [[features,legacyFeatures],[launch,legacyLaunch]]){
  assert.deepEqual(Object.keys(typed),Object.keys(legacy));
  for(const key of Object.keys(typed))assert.strictEqual(typed[key],legacy[key]);
 }
 const config=JSON.parse(readFileSync(new URL('../apps/web/tsconfig.json',import.meta.url),'utf8'));
 assert.equal(config.compilerOptions.strict,true);
 assert.equal(config.compilerOptions.noEmit,true);
 assert.ok(config.include.includes('src/**/*.ts'));
 for(const file of ['LaunchModal.jsx','Planner.tsx','Integrations.tsx','Runner.tsx']){
  const source=readFileSync(new URL('../apps/web/src/'+file,import.meta.url),'utf8');
  assert.doesNotMatch(source,/from ['"]\.\/(?:launch-view|feature-flags)\.mjs['"]/);
 }
});
test('Typed launch boundary treats malformed codes and missing observations conservatively',()=>{
 for(const value of [undefined,null,0,{},'A'.repeat(64),'a'.repeat(63),'a'.repeat(65)]){
  assert.equal(launch.validLaunchCode(value),false);
  assert.equal(launch.availableLaunchCode({ticket:value,session:'NONE'}),'');
  assert.equal(launch.executionLaunch({state:{phase:'WAITING_COMMIT'},ticket:value}),null);
 }
 assert.equal(launch.nextActivation(true,{action:'status',runner:null}),false);
 assert.equal(launch.planningLaunch({job:null}),null);
 assert.equal(features.readClientFeatures(null).chatgptWeb,false);
 assert.ok(Object.isFrozen(features.readClientFeatures()));
});

test('React TSX foundation uses real development declarations and strict JSX compilation',()=>{
 const json=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
 const config=json('apps/web/tsconfig.json'),web=json('apps/web/package.json'),lock=json('package-lock.json');
 assert.equal(config.compilerOptions.strict,true);
 assert.equal(config.compilerOptions.noEmit,true);
 assert.equal(config.compilerOptions.jsx,'react-jsx');
 assert.ok(config.include.includes('src/**/*.tsx'));
 assert.ok(config.include.includes('type-tests/**/*.tsx'));
 assert.equal(web.dependencies.react,'19.2.3');
 assert.equal(web.dependencies['react-dom'],'19.2.3');
 for(const name of ['@types/react','@types/react-dom']){
  assert.equal(web.dependencies[name],undefined);
  assert.match(web.devDependencies[name],/^19\.2\.\d+$/);
  assert.equal(lock.packages['apps/web'].devDependencies[name],web.devDependencies[name]);
  assert.equal(lock.packages['node_modules/'+name].version,web.devDependencies[name]);
  assert.equal(lock.packages['node_modules/'+name].dev,true);
 }
 assert.equal(lock.packages['node_modules/csstype'].dev,true);
});
