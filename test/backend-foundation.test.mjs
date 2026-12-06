import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=fileURLToPath(new URL('../',import.meta.url));
const json=path=>JSON.parse(readFileSync(join(root,path),'utf8'));

const requireApi=createRequire(new URL('../apps/api/package.json',import.meta.url));
const ts=requireApi('typescript');
// Inspect module specifiers, not arbitrary strings (e.g. authorized paths in
// external pilot repositories). Include type-only and dynamic imports.
function internalContractImports(source,filename='fixture.ts'){
 const tree=ts.createSourceFile(filename,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const violations=[];
 const inspect=node=>{
  if(node&&ts.isStringLiteralLike(node)&&/packages\/contracts\/src\//.test(node.text.replaceAll('\\','/')))violations.push(node.text);
 };
 function visit(node){
  if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))inspect(node.moduleSpecifier);
  else if(ts.isExternalModuleReference(node))inspect(node.expression);
  else if(ts.isImportTypeNode(node)&&ts.isLiteralTypeNode(node.argument))inspect(node.argument.literal);
  else if(ts.isCallExpression(node)&&(node.expression.kind===ts.SyntaxKind.ImportKeyword||(ts.isIdentifier(node.expression)&&node.expression.text==='require')))inspect(node.arguments[0]);
  ts.forEachChild(node,visit);
 }
 visit(tree);
 return violations;
}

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
  assert.deepEqual(internalContractImports(readFileSync(file,'utf8'),file),[],file);
 }
});

test('Public Node contract subpaths preserve the exact historical implementations and declarations',async()=>{
 const pkg=json('packages/contracts/package.json');
 for(const name of ['pilot-targets','workspace-view','workspace-details']){
  const entry=pkg.exports['./'+name];
  const base=name==='pilot-targets'?'./dist/policies/':'./dist/projections/';
  assert.deepEqual(entry,{types:base+name+'.d.mts',node:base+name+'.mjs'});
  assert.ok(readFileSync(join(root,'packages/contracts',entry.types),'utf8').length>0);
  const published=await import('@agent/contracts/'+name);
  const historical=await import('../packages/contracts/src/'+name+'.mjs');
  assert.deepEqual(Object.keys(published),Object.keys(historical));
  assert.ok(Object.keys(published).length>0);
  for(const key of Object.keys(historical))assert.strictEqual(published[key],historical[key],name+': '+key);
 }
});

test('Contract boundary inspects module imports without rejecting external pilot target paths',()=>{
 const target='../../packages/contracts/src/project-policy.mjs';
 const violations=[
  "import { isProjectId } from '"+target+"';",
  "import type { ProjectDetail } from '"+target+"';",
  "export * from '"+target+"';",
  "import '"+target+"';",
  "const policy = import('"+target+"');",
  "const policy = import(`"+target+"`);",
  "const policy = require('"+target+"');",
  "import policy = require('"+target+"');",
  "type Policy = import('"+target+"').Policy;"
 ];
 for(const source of violations)assert.deepEqual(internalContractImports(source),[target],source);
 const safe=[
  "import {pilotBase} from '@agent/contracts/pilot-targets';",
  "const file='packages/contracts/src/index.ts';",
  "const restrictions=['Un único commit; solo packages/contracts/src/index.ts.'];",
  "// import policy from '"+target+"';",
  "const message='packages/contracts/src/project-policy.mjs';"
 ];
 for(const source of safe)assert.deepEqual(internalContractImports(source),[],source);
});
