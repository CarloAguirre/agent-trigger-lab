import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const root=new URL('../packages/contracts/',import.meta.url);
test('Shared contracts expose compiled implementations and generated declarations only',async()=>{
 const pkg=JSON.parse(readFileSync(new URL('package.json',root),'utf8'));
 const config=JSON.parse(readFileSync(new URL('tsconfig.json',root),'utf8'));
 assert.equal(config.compilerOptions.strict,true);assert.equal(config.compilerOptions.declaration,true);assert.equal(config.compilerOptions.noEmitOnError,true);
 for(const [key,entry] of Object.entries(pkg.exports)){
  assert.match(entry.types,/^\.\/dist\/.*\.d\.mts$/);
  assert.ok(readFileSync(new URL(entry.types,root),'utf8').length>0,key);
  for(const target of Object.values(entry))assert.match(target,/^\.\/dist\//);
 }
 for(const name of ['planning','pilot-targets','workspace-view','workspace-details']){
  const entry=pkg.exports['./'+name];assert.ok(entry.node);assert.equal(entry.import,undefined);assert.equal(entry.default,undefined);
 }
 const observation=pkg.exports['./context-observation'];assert.equal(observation.import,observation.default);assert.equal(observation.node,undefined);
 const oldFiles=readdirSync(new URL('src/',root)).filter(n=>n.endsWith('.mjs')).sort();
 assert.deepEqual(oldFiles,['context-observation.mjs','index.mjs','pilot-targets.mjs','project-policy.mjs','workspace-details.mjs','workspace-view.mjs']);
 for(const file of oldFiles){
  const source=readFileSync(new URL('src/'+file,root),'utf8').split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('//'));
  assert.equal(source.length,1,file);assert.match(source[0],/^export (?:\*|\{[^}]+\}) from ['"][^'"]+['"];$/);
  const historical=await import(new URL('src/'+file,root));
  const publicPath=['index.mjs','project-policy.mjs'].includes(file)?'@agent/contracts':'@agent/contracts/'+file.replace(/\.mjs$/,'');
  const actual=await import(publicPath);
  for(const key of Object.keys(historical))assert.strictEqual(historical[key],actual[key],file+': '+key);
 }
 const manual=readdirSync(new URL('src/',root)).filter(n=>n.endsWith('.d.mts')).sort();
 assert.deepEqual(manual,['index.d.mts','project-policy.d.mts']);
});
