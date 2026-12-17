import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalProofStore} from '../apps/mcp/dist/modules/claude/proof-store.mjs';
test('local proof survives new store instance; never accepts another scope or corrupt evidence',async t=>{
 const root=await mkdtemp(join(tmpdir(),'acc-proof-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const id='12345678-1234-1234-1234-123456789abc';
 const scope={projectId:id,activityId:'a',proposalHash:'a'.repeat(64),repository:'Example/sandbox',branch:'experiment/project-'+id,base:'b'.repeat(40),commit:'c'.repeat(40)};
 const proof={...scope,source:'CLAUDE_LOCAL',profile:'npm-build-test',completedAt:Date.now(),attempts:1,tdd:'recovered-unverified',steps:['install','build','test'].map(name=>({name,exitCode:0,durationMs:1}))};
 const store=createLocalProofStore(root);assert.equal(store.read(scope),null);store.save(scope,proof);store.save(scope,proof);
 assert.deepEqual(createLocalProofStore(root).read(scope),proof);
 assert.throws(()=>store.read({...scope,activityId:'b'}),/Invalid persisted/);
 assert.throws(()=>store.save(scope,{...proof,attempts:2}),/Conflicting/);
 assert.equal(store.read({...scope,commit:'d'.repeat(40)}),null);
 await writeFile(join(root,id+'-'+scope.commit+'.json'),'{}');assert.throws(()=>store.read(scope),/Invalid persisted/);
});
