import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {workspaceReactBundle} from '../apps/mcp/src/workspace-react.mjs';
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
test('MCP declares its actual runtime dependencies and builds its workspace view without borrowing the web resolver',()=>{
 const mcp=json('../apps/mcp/package.json'),web=json('../apps/web/package.json'),root=json('../package.json');
 assert.equal(mcp.dependencies['@agent/contracts'],root.dependencies['@agent/contracts']);
 assert.equal(mcp.dependencies.esbuild,web.devDependencies.esbuild);
 const require=createRequire(new URL('../apps/mcp/package.json',import.meta.url));
 assert.equal(require('esbuild').version,mcp.dependencies.esbuild);
 const source=readFileSync(new URL('../apps/mcp/src/resources/react-bundle.mts',import.meta.url),'utf8');
 assert.match(source,/createRequire\(import\.meta\.url\)/);
 assert.doesNotMatch(source,/web\/package\.json/);
 const result=workspaceReactBundle();
 assert.equal(typeof result,'string');assert.ok(result.length>1000);
 assert.doesNotMatch(result,/<\/script/i);
 assert.equal(root.scripts['audit:all'],'npm audit --json');
 assert.equal(root.scripts['audit:runtime'],'npm audit --omit=dev --json');
});

test('Vite uses the audited patch in both workspaces and ExcelJS is absent from manifests and lockfile',()=>{
 const root=json('../package.json'),web=json('../apps/web/package.json'),api=json('../apps/api/package.json');
 assert.equal(root.devDependencies.vite,'6.4.6');
 assert.equal(web.devDependencies.vite,root.devDependencies.vite);
 for(const path of ['../package.json','../apps/web/package.json']){
  const require=createRequire(new URL(path,import.meta.url));
  assert.equal(require('vite/package.json').version,root.devDependencies.vite);
 }
 assert.equal(root.dependencies.exceljs,undefined);
 assert.equal(root.devDependencies.exceljs,undefined);
 const lock=json('../package-lock.json');
 assert.equal(lock.packages[''].devDependencies.exceljs,undefined);
 assert.ok(!Object.keys(lock.packages).some(path=>/(^|\/)node_modules\/exceljs$/.test(path)));
 assert.equal(api.dependencies.exceljs,undefined);
 const worker=readFileSync(new URL('../apps/api/src/modules/projects/infrastructure/edt-worker.ts',import.meta.url),'utf8');
 const parser=readFileSync(new URL('../apps/api/src/modules/projects/infrastructure/edt-ooxml.ts',import.meta.url),'utf8');
 assert.match(worker,/from '\.\/edt-ooxml\.js'/);
 assert.match(parser,/from 'jszip'/);
 assert.match(parser,/from 'saxes'/);
 assert.doesNotMatch(worker+parser,/from ['"]exceljs['"]/);
});

test('TypeORM is pinned to the verified candidate and glob remains development-only',()=>{
 const api=json('../apps/api/package.json'),lock=json('../package-lock.json');
 assert.equal(api.dependencies.typeorm,'1.1.4');
 assert.equal(lock.packages['apps/api'].dependencies.typeorm,'1.1.4');
 const orm=lock.packages['node_modules/typeorm'];
 assert.equal(orm.version,'1.1.4');assert.ok(orm.dependencies.tinyglobby);
 assert.equal(orm.dependencies.glob,undefined);
 for(const [path,entry] of Object.entries(lock.packages)){
  if(/(^|\/)node_modules\/(glob|minimatch)$/.test(path))assert.equal(entry.dev,true,path);
 }
});
