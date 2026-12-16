import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {restoreTddCheckpoint,tddCheckpointRef,checkpointFiles} from '../apps/mcp/dist/modules/claude/tdd-recovery.mjs';
const project='40abab6d-b99d-4e80-a0d7-66941e134e9f';
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'acc-tdd-recovery-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const git=async args=>{const output=execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'}});return args.includes('-z')?output:output.trim()};
 await git(['init','-q']);await git(['config','user.email','fixture@example.invalid']);await git(['config','user.name','Fixture']);await git(['config','core.autocrlf','false']);await writeFile(join(root,'package.json'),'{}\n');await git(['add','package.json']);await git(['commit','-qm','baseline']);const base=await git(['rev-parse','HEAD']);return {root,git,base};
}
test('explicit local TDD checkpoint restores untracked tests, keeps stash and HEAD, no model calls',async t=>{
 const {root,git,base}=await fixture(t),path='apps/api/test/web-ui.test.mjs';
 await mkdir(join(root,'apps/api/test'),{recursive:true});await writeFile(join(root,path),'// interrupted tests\n');
 await git(['stash','push','--include-untracked','-m','TDD fixture']);const sha=await git(['rev-parse','stash@{0}']);
 assert.deepEqual(await restoreTddCheckpoint(git,root,project,base,[path],async()=>{}),[]);
 const ref=tddCheckpointRef(project,base);await git(['update-ref',ref,sha]);
 let authorized=0;
 assert.deepEqual(await restoreTddCheckpoint(git,root,project,base,[path],async()=>{authorized++}),[path]);
 assert.equal(authorized,1);assert.equal(await readFile(join(root,path),'utf8'),'// interrupted tests\n');assert.equal(await git(['rev-parse','HEAD']),base);assert.equal(await git(['rev-parse',ref]),sha);assert.equal(await git(['rev-parse','stash@{0}']),sha);
});
test('checkpoint rejects paths outside current scope before restoring anything',async t=>{
 const {root,git,base}=await fixture(t);
 await mkdir(join(root,'apps/api/test'),{recursive:true});await writeFile(join(root,'apps/api/test/other.test.mjs'),'// other activity\n');
 await git(['stash','push','--include-untracked','-m','other']);await git(['update-ref',tddCheckpointRef(project,base),await git(['rev-parse','stash@{0}'])]);
 await assert.rejects(restoreTddCheckpoint(git,root,project,base,['apps/api/test/web-ui.test.mjs'],async()=>{throw Error('must not authorize')}),/TDD checkpoint/);assert.equal(await git(['status','--porcelain=v1','--untracked-files=all']),'');
});
test('checkpoint rejects symlink entries and production paths even if listed',()=>{
 const s='a'.repeat(40);
 assert.throws(()=>checkpointFiles('120000 blob '+s+'\tapps/api/test/a.mjs\0',['apps/api/test/a.mjs']),/TDD checkpoint/);
 assert.throws(()=>checkpointFiles('100644 blob '+s+'\tapps/api/src/app.ts\0',['apps/api/src/app.ts']),/TDD checkpoint/);
});
