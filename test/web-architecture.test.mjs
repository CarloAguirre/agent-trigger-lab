import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {posix} from 'node:path';
const requireWeb=createRequire(new URL('../apps/web/package.json',import.meta.url));
const ts=requireWeb('typescript');
const root=new URL('../apps/web/src/',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
function walk(dir=''){
 return readdirSync(new URL(dir,root),{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(dir+entry.name+'/'):[dir+entry.name]);
}
const files=walk().filter(name=>/\.tsx?$/.test(name));
const known=new Set(files);
function resolveLocal(source,specifier){
 const path=posix.normalize(posix.join(posix.dirname(source),specifier));
 if(path.endsWith('.css'))return null;
 const target=[path,path+'.ts',path+'.tsx',path+'/index.ts',path+'/index.tsx'].find(x=>known.has(x));
 assert.ok(target,source+': unresolved local typed import '+specifier);
 return target;
}
function owner(path){return path.startsWith('modules/')?path.split('/').slice(0,2).join('/'):path.split('/')[0]}
function publicModulePath(path){return /^modules\/[^/]+\/(?:index\.ts|types\.ts|projections\.ts|services\/index\.ts)$/.test(path)}
function typeOnly(node){
 if(ts.isImportDeclaration(node)){
  const c=node.importClause;
  return !!c&&(c.isTypeOnly||(!c.name&&c.namedBindings&&ts.isNamedImports(c.namedBindings)&&c.namedBindings.elements.length>0&&c.namedBindings.elements.every(e=>e.isTypeOnly)));
 }
 if(ts.isExportDeclaration(node))return node.isTypeOnly||!!(node.exportClause&&ts.isNamedExports(node.exportClause)&&node.exportClause.elements.length&&node.exportClause.elements.every(e=>e.isTypeOnly));
 return false;
}
function isService(path){return /(^|\/)services\//.test(path)}
function inspect(){
 const graph=new Map(files.map(name=>[name,[]]));
 for(const name of files){
  const source=read(name);
  assert.doesNotMatch(source,/@ts-(?:ignore|nocheck|expect-error)\b/,name);
  const tree=ts.createSourceFile(name,source,ts.ScriptTarget.Latest,true,name.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  function check(specifier,onlyType=false){
   if(!specifier||!ts.isStringLiteralLike(specifier))return;
   const path=specifier.text.replaceAll('\\','/');
   assert.doesNotMatch(path,/packages\/contracts\/src\//,name+': '+path);
   assert.doesNotMatch(path,/^\.\.?\/.*\.(?:jsx|mjs)$/,name+': '+path);
   assert.doesNotMatch(path,/^@agent\/contracts\/(?:planning|pilot-targets|workspace-view|workspace-details)$/,name+': Node-only subpath');
   if(!path.startsWith('.'))return;
   const target=resolveLocal(name,path);
   if(!target)return;
   if(name.includes('/')){
    assert.ok(target.includes('/'),name+': imports root compatibility facade '+target);
    if(name.startsWith('shared/')||name.startsWith('config/'))assert.doesNotMatch(target,/^(?:modules|app)\//,name+': shared/config cannot depend on a feature');
    if(target.startsWith('modules/')&&owner(name)!==owner(target))assert.ok(publicModulePath(target),name+': cross-module private import '+target);
    if(/(^|\/)(?:components|pages|layouts)\//.test(name))assert.ok(!isService(target),name+': visual layer bypasses hooks '+target);
    if(target==='shared/services/http-client.ts')assert.ok(isService(name),name+': raw HTTP client outside service');
   }
   if(!onlyType)graph.get(name).push(target);
  }
  function visit(node){
   assert.notEqual(node.kind,ts.SyntaxKind.AnyKeyword,name+': explicit any type');
   if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))check(node.moduleSpecifier,typeOnly(node));
   else if(ts.isImportTypeNode(node)&&ts.isLiteralTypeNode(node.argument))check(node.argument.literal,true);
   else if(ts.isCallExpression(node)){
    if(node.expression.kind===ts.SyntaxKind.ImportKeyword)check(node.arguments[0]);
    if(ts.isIdentifier(node.expression)&&node.expression.text==='fetch')assert.equal(name,'shared/services/http-client.ts',name+': direct fetch outside transport');
    if(ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='fetch')assert.equal(name,'shared/services/http-client.ts',name+': direct fetch outside transport');
   }
   ts.forEachChild(node,visit);
  }
  visit(tree);
 }
 return graph;
}
test('Native frontend source preserves strict typed module boundaries recursively',()=>{
 assert.ok(files.length>=17);
 const graph=inspect();
 const visiting=new Set(),done=new Set();
 function visit(node,stack=[]){
  if(done.has(node))return;
  assert.ok(!visiting.has(node),'Runtime import cycle: '+[...stack,node].join(' -> '));
  visiting.add(node);
  for(const child of graph.get(node)||[])visit(child,[...stack,node]);
  visiting.delete(node);done.add(node);
 }
 for(const node of graph.keys())visit(node);
});
test('Feature modules expose real layers and Desktop roadmap remains independent of local HTTP and session state',()=>{
 const graph=inspect();
 for(const feature of ['projects','planning','integrations','orchestration','auth','legacy','workspace'])assert.ok(known.has('modules/'+feature+'/index.ts'),feature);
 for(const feature of ['projects','planning','integrations','orchestration','auth']){
  assert.ok(files.some(name=>name.startsWith('modules/'+feature+'/hooks/')),feature+' hooks');
  assert.ok(files.some(name=>name.startsWith('modules/'+feature+'/services/')),feature+' services');
  assert.ok(files.some(name=>name.startsWith('modules/'+feature+'/components/')),feature+' components');
 }
 const seen=new Set();
 function reachable(path){if(seen.has(path))return;seen.add(path);for(const child of graph.get(path)||[])reachable(child)}
 reachable('modules/workspace/entry.tsx');
 for(const name of seen)assert.doesNotMatch(name,/^(?:app\/|shared\/services\/|modules\/(?:auth|integrations|orchestration|projects|legacy)\/)/,name);
 assert.ok(seen.has('modules/workspace/domain/snapshots.ts'));
 assert.ok(seen.has('modules/workspace/components/ActivityDetailModal.tsx'));
 assert.ok(read('main.tsx').includes('createRoot(mount)'));
 const main=read('main.tsx');
 assert.doesNotMatch(main,/useState|fetch\(|api\(/);
});
