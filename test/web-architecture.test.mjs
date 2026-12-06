import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const requireWeb=createRequire(new URL('../apps/web/package.json',import.meta.url));
const ts=requireWeb('typescript');
const root=new URL('../apps/web/src/',import.meta.url);
test('Native frontend source preserves strict typed module boundaries',()=>{
 const files=readdirSync(root).filter(name=>/\.tsx?$/.test(name));
 assert.ok(files.length>=17);
 for(const name of files){
  const source=readFileSync(new URL(name,root),'utf8');
  assert.doesNotMatch(source,/@ts-(?:ignore|nocheck|expect-error)\b/,name);
  const tree=ts.createSourceFile(name,source,ts.ScriptTarget.Latest,true,name.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  function check(specifier){
   if(!specifier||!ts.isStringLiteralLike(specifier))return;
   const path=specifier.text.replaceAll('\\','/');
   assert.doesNotMatch(path,/packages\/contracts\/src\//,name+': '+path);
   assert.doesNotMatch(path,/^\.\.?\/.*\.(?:jsx|mjs)$/,name+': '+path);
   assert.doesNotMatch(path,/^@agent\/contracts\/(?:planning|pilot-targets|workspace-view|workspace-details)$/,name+': Node-only subpath');
  }
  function visit(node){
   assert.notEqual(node.kind,ts.SyntaxKind.AnyKeyword,name+': explicit any type');
   if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))check(node.moduleSpecifier);
   else if(ts.isImportTypeNode(node)&&ts.isLiteralTypeNode(node.argument))check(node.argument.literal);
   else if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword)check(node.arguments[0]);
   ts.forEachChild(node,visit);
  }
  visit(tree);
 }
});
