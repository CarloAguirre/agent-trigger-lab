import test from 'node:test';
import assert from 'node:assert/strict';
import {createVerifiedDraftPr} from '../apps/api/dist/modules/orchestration/domain/integration-pr.js';
const s={projectId:'12345678-1234-1234-1234-123456789abc',repository:'Example/sandbox',baseBranch:'develop',branch:'experiment/project-12345678-1234-1234-1234-123456789abc',base:'a'.repeat(40),head:'b'.repeat(40),proposalHash:'c'.repeat(64)};
const pr={number:5,state:'open',draft:true,head:{ref:s.branch,sha:s.head,repo:{full_name:s.repository}},base:{ref:s.baseBranch,sha:s.base,repo:{full_name:s.repository}}};
test('Draft integration reuses an exact existing PR, rejects mismatches and never merges',async()=>{
 let calls=[];const gh=async args=>{calls.push(args);return [pr]};
 assert.equal((await createVerifiedDraftPr(gh,s,async()=>{})).number,5);assert.equal(calls.length,1);
 await assert.rejects(()=>createVerifiedDraftPr(async()=>[{...pr,draft:false}],s,async()=>{}),/no coincide/);
 await assert.rejects(()=>createVerifiedDraftPr(async()=>[{...pr,head:{...pr.head,sha:'e'.repeat(40)}}],s,async()=>{}),/no coincide/);
 await assert.rejects(()=>createVerifiedDraftPr(async()=>[pr,pr],s,async()=>{}),/ambiguo/);
 let guards=0;await assert.rejects(()=>createVerifiedDraftPr(async args=>{assert.ok(!args.includes('POST'));return []},s,async()=>{if(++guards===2)throw Error('revoked')}),/revoked/);
});
