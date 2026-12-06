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
test('Native planning and orchestration use public shared project policy exports',()=>{
 const rootPath=join(root,'apps/api/src/modules');
 function walk(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(join(dir,entry.name)):[join(dir,entry.name)]);
 }
 for(const file of ['planning','orchestration'].flatMap(module=>walk(join(rootPath,module))).filter(path=>path.endsWith('.ts'))){
  assert.doesNotMatch(readFileSync(file,'utf8'),/packages\/contracts\/src\/project-policy\.mjs/,file);
 }
});
