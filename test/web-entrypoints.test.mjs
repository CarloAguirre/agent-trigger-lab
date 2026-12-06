import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const web=new URL('../apps/web/',import.meta.url);
const read=path=>readFileSync(new URL(path,web),'utf8');
test('All original frontend modules have typed implementations and compatibility wrappers only',()=>{
 const names=['ActivityDetailModal','Integrations','LaunchModal','Planner','PlanningChannel','Projects','Runner','components','entry','main','workspace-roadmap'];
 for(const name of names){
  assert.ok(read('src/'+name+'.tsx').length>0,name);
  const legacy=read('src/'+name+'.jsx').split('\n').filter(line=>line.trim()&&!line.trim().startsWith('//'));
  assert.ok(legacy.length&&legacy.every(line=>/^(?:export (?:\*|\{default\}) from|import) '\.\/[\w-]+\.tsx';$/.test(line)),name);
 }
 for(const name of ['feature-flags','launch-view','plan-view']){
  assert.ok(read('src/'+name+'.ts').length>0,name);
  assert.match(read('src/'+name+'.mjs'),/export \* from '\.\/[\w-]+\.ts'/);
 }
 assert.equal(readdirSync(new URL('src/',web)).filter(x=>x.endsWith('.tsx')).length,11);
 assert.match(read('index.html'),/src\/entry\.tsx/);
 assert.match(JSON.parse(read('package.json')).scripts['build:compat'],/src\/main\.tsx/);
 const mcp=readFileSync(new URL('../apps/mcp/src/workspace-react.mjs',import.meta.url),'utf8');
 assert.match(mcp,/src\/workspace-roadmap\.tsx/);
 assert.match(read('src/main.tsx'),/agent-session-expired/);
 assert.match(read('src/main.tsx'),/if\(!mount\)throw Error/);
});
