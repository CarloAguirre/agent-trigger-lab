import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {existingVerification,validClaudeLocalScope,matchesClaudeLocalEvidence} from '@agent/contracts';
import {createLocalProofStore} from '../apps/mcp/dist/modules/claude/proof-store.mjs';
const marker='ACC_VERIFY_EXISTING: build,test';
const activity={mode:'AGENT',description:marker,objective:marker,validation:marker,acceptance:['npm run build','npm test']};
const projectId='12345678-1234-1234-1234-123456789abc',base='a'.repeat(40);
const scope={projectId,activityId:'verify-a',proposalHash:'b'.repeat(64),repository:'Example/sandbox',branch:'experiment/project-'+projectId,base,commit:base,verificationOnly:true};
const proof=s=>({...s,source:'CLAUDE_LOCAL',profile:'npm-build-test',completedAt:Date.now(),attempts:0,tdd:'not-applicable',steps:['install','build','test'].map(name=>({name,exitCode:0,durationMs:1}))});
test('existing SHA path is explicit original EDT opt-in, not inference from a green build',()=>{
 assert.deepEqual(existingVerification(activity),{visual:false});
 for(const patch of [{description:'Verify full UI'},{objective:'Implement missing feature'},{acceptance:['npm run build','npm test','Business requirement']},{mode:'EXTERNAL'}])assert.equal(existingVerification({...activity,...patch}),null);
 assert.deepEqual(existingVerification({...activity,description:marker+',visual',objective:marker+',visual',validation:marker+',visual',acceptance:[...activity.acceptance,'Pixel Perfect']}),{visual:true});
 assert.ok(validClaudeLocalScope(scope));const {verificationOnly,...ordinary}=scope;assert.equal(validClaudeLocalScope(ordinary),false);
 assert.ok(matchesClaudeLocalEvidence(proof(scope),scope));assert.equal(matchesClaudeLocalEvidence({...proof(scope),attempts:1},scope),false);
 assert.ok(matchesClaudeLocalEvidence({...proof({...ordinary,commit:'c'.repeat(40)}),attempts:4},{...ordinary,commit:'c'.repeat(40)}));
});
test('multiple verification activities can share a SHA without overwriting evidence',async t=>{
 const root=await mkdtemp(join(tmpdir(),'acc-existing-proof-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const store=createLocalProofStore(root),other={...scope,activityId:'verify-b'};
 const first=proof(scope),second=proof(other);store.save(scope,first);store.save(other,second);
 assert.deepEqual(store.read(scope),first);assert.deepEqual(createLocalProofStore(root).read(other),second);
});
