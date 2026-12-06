import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,methodology} from '@agent/contracts/planning';
import {deriveUnifiedScope,withinUnifiedScope} from '../apps/api/dist/modules/orchestration/domain/unified-launch-policy.js';
const fixture=(paths,activities=[{id:'a',scope:'DEVELOPMENT'},{id:'b',scope:'DEVELOPMENT'},{id:'qa',scope:'EXTERNAL'}])=>{
 const snapshot={schema:2,projectId:'12345678-1234-1234-1234-123456789abc',projectName:'Synthetic',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths},methodology,activities,assumptions:[],stages:[]};
 return {...snapshot,contextHash:hash(snapshot)};
};
test('Play derives deterministic bounded source scope and activity limit from the verified inventory and EDT',()=>{
 const context=fixture(['apps/web/src/App.tsx','apps/api/test/health.test.mjs','apps/api/src/app.ts','packages/contracts/src/index.ts','apps/web/src/api/health.ts','README.md','package.json','.github/workflows/ci.yml','src/.env','src/private.key','apps/web/src/AGENTS.md']);
 const scope=deriveUnifiedScope(context);
 assert.deepEqual(scope,{files:[],directories:['apps/api/src','apps/api/test','apps/web/src','packages/contracts/src'],maxAgentActivities:2});
 assert.deepEqual(deriveUnifiedScope(fixture([...context.repository.paths].reverse())),scope);
 for(const path of ['apps/web/src/api/tasks.ts','apps/api/test/tasks.test.mjs','packages/contracts/src/index.ts'])assert.equal(withinUnifiedScope(scope,path),true,path);
 for(const path of ['package.json','.github/workflows/ci.yml','apps/web/src/.env','apps/web/src/AGENTS.md','apps/web/src-other/index.ts','apps/web/package.json','outside/index.ts'])assert.equal(withinUnifiedScope(scope,path),false,path);
});
test('Automatic scope fails closed without source inventory or development and does not grant the root',()=>{
 assert.deepEqual(deriveUnifiedScope(fixture(['main.py','tools/task.go','README.md'])),{files:['main.py','tools/task.go'],directories:[],maxAgentActivities:2});
 assert.throws(()=>deriveUnifiedScope(fixture(['README.md','.github/workflows/ci.yml','src/.env'])));
 assert.throws(()=>deriveUnifiedScope(fixture(['src/a.ts'],[{id:'qa',scope:'EXTERNAL'}])));
 const context=fixture(['src/a.ts']);context.repository.paths.push('other/index.ts');assert.throws(()=>deriveUnifiedScope(context));
 assert.throws(()=>deriveUnifiedScope(fixture(Array.from({length:201},(_,i)=>'pkg'+i+'/src/a.ts'))));
});
