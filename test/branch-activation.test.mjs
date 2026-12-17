import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {activateAuthorizedBranch} from '../apps/mcp/dist/modules/claude/branch-activation.mjs';
import {createAutoCheckpoint} from '../apps/mcp/dist/modules/claude/auto-checkpoint.mjs';
test('resume from main verifies remote, activates exact branch and keeps checkpoints, main and divergent work intact',async t=>{
 const root=await mkdtemp(join(tmpdir(),'acc-branch-resume-')),repo=join(root,'repo'),remote=join(root,'remote.git');t.after(()=>rm(root,{recursive:true,force:true}));await mkdir(repo);
 const run=(args,extra={})=>{const s=execFileSync('git',args,{cwd:repo,env:{...process.env,...extra},encoding:'utf8',stdio:['ignore','pipe','pipe']});return args.includes('-z')?s:s.trim()};
 const git=async args=>run(args),indexGit=async args=>run(args,{GIT_INDEX_FILE:join(root,'private-index')});
 const projectId='12345678-1234-1234-1234-123456789abc',branch='experiment/project-'+projectId,authorize=async()=>{};
 run(['init','--bare',remote]);run(['init','-b','main']);run(['config','user.email','acc@example.invalid']);run(['config','user.name','ACC']);run(['config','core.autocrlf','false']);
 await writeFile(join(repo,'a.ts'),'main');run(['add','.']);run(['commit','-m','main']);const main=run(['rev-parse','HEAD']);
 run(['switch','-c',branch]);await writeFile(join(repo,'a.ts'),'prior activity');run(['add','.']);run(['commit','-m','previous activity']);const base=run(['rev-parse','HEAD']);
 run(['remote','add','origin',remote]);run(['push','origin',branch]);
 const input={projectId,repository:'Example/sandbox',branch,base,proposalHash:'a'.repeat(64),activityId:'next',paths:['a.ts','a.test.ts']};
 const cp=createAutoCheckpoint(input,repo,git,indexGit,authorize),activate=()=>activateAuthorizedBranch(git,input,authorize,c=>cp.isRecoverableCommit(c));
 await writeFile(join(repo,'a.test.ts'),'test');assert.equal(await cp.save('tdd'),true);await cp.preserveRecognizedDirty();
 const stashes=run(['stash','list']);run(['switch','main']);
 await writeFile(join(repo,'dirty.txt'),'user');await assert.rejects(activate(),/uncommitted changes/);assert.equal(run(['branch','--show-current']),'main');assert.equal(await readFile(join(repo,'dirty.txt'),'utf8'),'user');await rm(join(repo,'dirty.txt'));
 assert.equal(await activate(),true);assert.equal(run(['rev-parse','HEAD']),base);
 assert.deepEqual(await cp.restore('tdd'),['a.test.ts']);assert.equal(await readFile(join(repo,'a.test.ts'),'utf8'),'test');
 await writeFile(join(repo,'a.ts'),'next implementation');await cp.save('implementation');run(['add','.']);run(['commit','-m','unpublished candidate']);const commit=run(['rev-parse','HEAD']);assert.equal(await cp.markCommit(commit),true);
 run(['switch','main']);assert.equal(await activate(),true);assert.equal(await cp.recoverCommit(),commit);
 assert.equal(run(['rev-parse','main']),main);assert.equal(run(['stash','list']),stashes);
 await writeFile(join(repo,'a.ts'),'other commit');run(['add','.']);run(['commit','-m','unrecognized work']);const divergent=run(['rev-parse','HEAD']);run(['switch','main']);
 await assert.rejects(activate(),/diverged/);assert.equal(run(['branch','--show-current']),'main');assert.equal(run(['rev-parse',branch]),divergent);
 // A missing local target can be recreated only at the verified remote SHA.
 // Use a distinct authorized branch, no deletion or reset of the existing one.
 const id2='87654321-4321-4321-4321-cba987654321',branch2='experiment/project-'+id2;
 run(['push','origin',base+':refs/heads/'+branch2]);assert.equal(await activateAuthorizedBranch(git,{projectId:id2,branch:branch2,base},authorize,async()=>false),true);
 assert.equal(run(['branch','--show-current']),branch2);assert.equal(run(['rev-parse','HEAD']),base);assert.equal(run(['rev-parse','main']),main);
 run(['switch','main']);await assert.rejects(activateAuthorizedBranch(git,{projectId:id2,branch:branch2,base:main},authorize,async()=>false),/Authorized SHA changed/);assert.equal(run(['branch','--show-current']),'main');
});
