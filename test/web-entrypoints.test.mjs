import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const web=new URL('../apps/web/',import.meta.url);
const read=path=>readFileSync(new URL(path,web),'utf8');
function compatibilityStatements(source){
 return source.split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&!line.startsWith('//'));
}
function isCompatibilityWrapper(source,name){
 const lines=compatibilityStatements(source);
 const target="'./"+name+".tsx';";
 const allowed=new Set(['export * from '+target,'export {default} from '+target,'import '+target]);
 return lines.length>0&&lines.every(line=>allowed.has(line));
}
test('Compatibility wrapper validation accepts LF and CRLF but rejects implementation code or the wrong target',()=>{
 const valid="// Compatibility export.\nexport * from './ActivityDetailModal.tsx';\n";
 assert.equal(isCompatibilityWrapper(valid,'ActivityDetailModal'),true);
 assert.equal(isCompatibilityWrapper(valid.replaceAll('\n','\r\n'),'ActivityDetailModal'),true);
 assert.equal(isCompatibilityWrapper(valid+'const duplicate=1;\r\n','ActivityDetailModal'),false);
 assert.equal(isCompatibilityWrapper(valid,'LaunchModal'),false);
 assert.equal(isCompatibilityWrapper('// Compatibility export.\r\n','ActivityDetailModal'),false);
});
test('All original frontend modules have typed implementations and compatibility wrappers only',()=>{
 const names=['ActivityDetailModal','Integrations','LaunchModal','Planner','PlanningChannel','Projects','Runner','components','entry','main','workspace-roadmap'];
 for(const name of names){
  assert.ok(read('src/'+name+'.tsx').length>0,name);
  assert.ok(isCompatibilityWrapper(read('src/'+name+'.jsx'),name),name);
 }
 for(const name of ['feature-flags','launch-view','plan-view']){
  assert.ok(read('src/'+name+'.ts').length>0,name);
  assert.match(read('src/'+name+'.mjs'),/export \* from '\.\/[\w-]+\.ts'/);
 }
 assert.equal(readdirSync(new URL('src/',web)).filter(x=>x.endsWith('.tsx')).length,11);
 assert.match(read('index.html'),/src\/entry\.tsx/);
 assert.match(JSON.parse(read('package.json')).scripts['build:compat'],/src\/main\.tsx/);
 const mcp=readFileSync(new URL('../apps/mcp/src/resources/react-bundle.mts',import.meta.url),'utf8');
 assert.match(mcp,/src\/modules\/workspace\/entry\.tsx/);
 assert.match(read('src/modules/auth/hooks/useLocalSession.ts'),/agent-session-expired/);
 assert.match(read('src/main.tsx'),/if\(!mount\)throw Error/);
});
