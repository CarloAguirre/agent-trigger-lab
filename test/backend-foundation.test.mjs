import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const json=path=>JSON.parse(readFileSync(join(root,path),'utf8'));
test('Root Node engine matches the verified Node 22 line and TypeORM minimum',()=>{
 const manifest=json('package.json'),lock=json('package-lock.json');
 assert.equal(manifest.engines.node,'^22.13.0');
 assert.deepEqual(lock.packages[''].engines,manifest.engines);
 assert.equal(lock.packages['node_modules/typeorm'].engines.node,'^20.19.0 || ^22.13.0 || >=24.11.0');
 const [major,minor]=process.versions.node.split('.').map(Number);
 assert.ok(major===22&&minor>=13,'Use Node 22.13 or newer within Node 22');
});
test('Native planning and orchestration use public shared contract exports',()=>{
 const rootPath=join(root,'apps/api/src/modules');
 function walk(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(join(dir,entry.name)):[join(dir,entry.name)]);
 }
 for(const file of ['planning','orchestration'].flatMap(module=>walk(join(rootPath,module))).filter(path=>path.endsWith('.ts'))){
  assert.doesNotMatch(readFileSync(file,'utf8'),/packages\/contracts\/src\//,file);
 }
});

test('Public Node contract subpaths preserve the exact historical implementations and declarations',async()=>{
 const pkg=json('packages/contracts/package.json');
 for(const name of ['pilot-targets','workspace-view','workspace-details']){
  const entry=pkg.exports['./'+name];
  assert.deepEqual(entry,{types:'./src/'+name+'.d.mts',node:'./src/'+name+'.mjs'});
  assert.ok(readFileSync(join(root,'packages/contracts',entry.types),'utf8').length>0);
  const published=await import('@agent/contracts/'+name);
  const historical=await import('../packages/contracts/src/'+name+'.mjs');
  assert.deepEqual(Object.keys(published),Object.keys(historical));
  assert.ok(Object.keys(published).length>0);
  for(const key of Object.keys(historical))assert.strictEqual(published[key],historical[key],name+': '+key);
 }
});
