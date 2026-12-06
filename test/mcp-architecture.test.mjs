import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {posix} from 'node:path';
import {Readable} from 'node:stream';
import {readJson} from '../apps/mcp/dist/transport/http.mjs';
const root=new URL('../apps/mcp/src/',import.meta.url);
const requireMcp=createRequire(new URL('../apps/mcp/package.json',import.meta.url));
const ts=requireMcp('typescript');
const read=path=>readFileSync(new URL(path,root),'utf8');
function walk(dir=''){
 return readdirSync(new URL(dir,root),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+e.name+'/'):[dir+e.name]);
}
test('Native MCP module graph has strict typed source boundaries and no runtime import cycles',()=>{
 const files=walk().filter(name=>name.endsWith('.mts')&&!name.endsWith('.d.mts'));
 assert.ok(files.length>=16);
 const graph=new Map(files.map(name=>[name,[]]));
 for(const name of files){
  const source=read(name);
  assert.doesNotMatch(source,/@ts-(?:ignore|nocheck|expect-error)\b/,name);
  const tree=ts.createSourceFile(name,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  function check(specifier,typeOnly=false){
   if(!specifier||!ts.isStringLiteralLike(specifier))return;
   const path=specifier.text.replaceAll('\\','/');
   assert.doesNotMatch(path,/packages\/contracts\/src\/|apps\/api\//,name+': '+path);
   if(path.startsWith('node:')&&name.startsWith('transport/'))assert.doesNotMatch(path,/^node:(?:fs|child_process|crypto|os)$/,name+': transport bypasses domain');
   if(!path.startsWith('.'))return;
   const resolved=posix.normalize(posix.join(posix.dirname(name),path));
   if(resolved.startsWith('../')){
    assert.equal(name,'modules/legacy/diagnostics.mts');
    assert.match(resolved,/^(?:\.\.\/){3}src\/(?:ci-report|repair-v61|repair-v62)\.mjs$/);
    return;
   }
   const target=resolved.replace(/\.mjs$/,'.mts');
   assert.ok(graph.has(target),name+': non-native or missing import '+target);
   if(name.startsWith('shared/')||name.startsWith('config/'))assert.doesNotMatch(target,/^(?:modules|transport|protocol|resources)\//,name);
   if(!typeOnly)graph.get(name).push(target);
  }
  function visit(node){
   assert.notEqual(node.kind,ts.SyntaxKind.AnyKeyword,name+': explicit any');
   if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))check(node.moduleSpecifier,!!(node.isTypeOnly||node.importClause?.isTypeOnly));
   else if(ts.isImportTypeNode(node)&&ts.isLiteralTypeNode(node.argument))check(node.argument.literal,true);
   else if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword)check(node.arguments[0]);
   ts.forEachChild(node,visit);
  }
  visit(tree);
 }
 const done=new Set(),active=new Set();
 function dfs(name,stack=[]){
  if(done.has(name))return;
  assert.ok(!active.has(name),'MCP import cycle: '+[...stack,name].join(' -> '));
  active.add(name);for(const child of graph.get(name))dfs(child,[...stack,name]);active.delete(name);done.add(name);
 }
 for(const name of graph.keys())dfs(name);
 for(const wrapper of ['activity-bridge.mjs','planning-bridge.mjs','workspace-react.mjs','protocol/catalog.mjs','resources/assets.mjs'])assert.match(read(wrapper),/export \* from ['"][^'"]*dist\//);
 const pkg=JSON.parse(readFileSync(new URL('../apps/mcp/package.json',import.meta.url),'utf8'));
 assert.equal(pkg.scripts.dev,'node dist/main.mjs');assert.equal(pkg.scripts.start,'node dist/main.mjs');
});
test('MCP JSON transport preserves UTF-8 across chunks and bounds raw bytes',async()=>{
 const original={description:'Planificación: acción técnica, áéíóú y 🚀'};
 const bytes=Buffer.from(JSON.stringify(original),'utf8');
 assert.deepEqual(await readJson(Readable.from(Array.from(bytes,b=>Buffer.from([b]))),bytes.length),original);
 await assert.rejects(()=>readJson(Readable.from([bytes]),bytes.length-1),/body too large/);
 await assert.rejects(()=>readJson(Readable.from([Buffer.from('{broken')])),SyntaxError);
 assert.deepEqual(await readJson(Readable.from([])),{});
});
