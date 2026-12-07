import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,realpath,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import runner from '../extensions/acc-connector/runner.cjs';
const {repositoryFromOrigin,validJob,buildEnvironment,runCandidate}=runner;
const projectId='12345678-1234-1234-1234-123456789abc',jobId='12345678-1234-1234-1234-123456789abd',commit='a'.repeat(40),repo='Example/sandbox';
const job=()=>({projectId,executionId:projectId,proposalHash:'c'.repeat(64),activityId:'alpha',repository:repo,branch:'experiment/project-'+projectId,commit,runId:'1',expiresAt:Date.now()+120000,jobId,profile:'npm-build-test'});
test('Connector recognizes only credential-free GitHub origins and exact bounded jobs',()=>{
 for(const origin of ['https://github.com/Example/sandbox.git','git@github.com:Example/sandbox.git','ssh://git@github.com/Example/sandbox'])assert.equal(repositoryFromOrigin(origin),repo);
 for(const origin of ['https://token@github.com/Example/sandbox.git','https://github.com.evil/Example/sandbox','file:///tmp/repo','git@github.com:../sandbox','https://github.com/Example/sandbox/extra'])assert.equal(repositoryFromOrigin(origin),null);
 assert.ok(validJob(job(),repo));assert.ok(!validJob({...job(),command:'echo unsafe'},repo));assert.ok(!validJob({...job(),branch:'main'},repo));assert.ok(!validJob(job(),'Other/repo'));
 const combined='experiment/candidate-'+projectId+'/'+ 'd'.repeat(64);
 assert.ok(validJob({...job(),branch:combined},repo));
 for(const branch of [combined+'/extra',combined.slice(0,-1),combined.replace(projectId,jobId),'experiment/activity-'+projectId+'/1'])assert.ok(!validJob({...job(),branch},repo));
 const env=buildEnvironment('/tmp/profile',{PATH:'/bin',GITHUB_TOKEN:'secret',AWS_SECRET_ACCESS_KEY:'secret',DATABASE_URL:'secret',NODE_OPTIONS:'--require evil'});
 assert.equal(env.PATH,'/bin');for(const k of ['GITHUB_TOKEN','AWS_SECRET_ACCESS_KEY','DATABASE_URL','NODE_OPTIONS'])assert.equal(env[k],undefined);
});
test('Executor uses fixed commands in isolated candidate and refuses mismatched remote SHA',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'acc-cd-')));t.after(()=>rm(root,{recursive:true,force:true}));
 const folder=join(root,'source'),storage=join(root,'storage');await mkdir(folder);await writeFile(join(folder,'keep.txt'),'local changes');
 const calls=[],tools={git:'git',node:'node',npm:'npm-cli.js'};
 let mismatch=false;
 const execute=async(file,args,opts)=>{
  calls.push({file,args,cwd:opts.cwd});
  if(args.includes('--show-toplevel'))return {exitCode:0,output:folder};
  if(args.includes('get-url'))return {exitCode:0,output:'https://github.com/Example/sandbox.git'};
  if(args.includes('FETCH_HEAD'))return {exitCode:0,output:mismatch?'b'.repeat(40):commit};
  if(args.includes('worktree')){await mkdir(args.at(-2),{recursive:true});return {exitCode:0,output:''}}
  if(args.includes('HEAD'))return {exitCode:0,output:commit};
  return {exitCode:0,output:''};
 };
 const result=await runCandidate(job(),{folder,storage,repository:repo,tools},{execute});
 assert.equal(result.report.status,'PASS');assert.equal(result.report.steps.length,5);
 assert.ok(calls.filter(c=>c.file==='node').every(c=>c.cwd===result.directory));
 assert.ok(calls.every(c=>!c.args.includes('pull')&&!c.args.includes('push')&&!c.args.includes('reset')));
 const combined={...job(),jobId:'12345678-1234-1234-1234-123456789abf',branch:'experiment/candidate-'+projectId+'/'+ 'd'.repeat(64)};
 const combinedResult=await runCandidate(combined,{folder,storage,repository:repo,tools},{execute});
 assert.equal(combinedResult.report.status,'PASS');assert.ok(calls.some(c=>c.args.includes('refs/heads/'+combined.branch)));
 const before=calls.length;mismatch=true;
 const fail=await runCandidate({...job(),jobId:'12345678-1234-1234-1234-123456789abe'},{folder,storage,repository:repo,tools},{execute});
 assert.equal(fail.report.status,'FAIL');assert.deepEqual(fail.report.steps.map(s=>s.name),['fetch']);
 assert.ok(!calls.slice(before).some(c=>c.args.includes('worktree')));
});

test('Real Git worktree and real npm profile validate an isolated candidate without changing the dirty source checkout',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'acc-cd-real-')));t.after(()=>rm(root,{recursive:true,force:true}));
 const folder=join(root,'source'),storage=join(root,'storage');await mkdir(folder);
 const tools=await runner.resolveTools();
 const git=(...args)=>execFileSync(tools.git,args,{cwd:folder,encoding:'utf8'}).trim();
 git('init','-b','main');git('config','user.email','synthetic@example.invalid');git('config','user.name','ACC synthetic test');git('config','commit.gpgsign','false');
 await writeFile(join(folder,'package.json'),JSON.stringify({name:'acc-local-fixture',version:'1.0.0',private:true,scripts:{build:'node build.cjs',test:'node test.cjs'}}));
 await writeFile(join(folder,'build.cjs'),"require('node:fs').writeFileSync('artifact.txt','validated');");
 await writeFile(join(folder,'test.cjs'),"require('node:assert/strict').equal(require('node:fs').readFileSync('artifact.txt','utf8'),'validated');");
 await writeFile(join(folder,'keep.txt'),'committed');
 git('add','.');git('commit','-m','synthetic fixture');
 const head=git('rev-parse','HEAD');git('remote','add','origin','https://github.com/Example/sandbox.git');
 await writeFile(join(folder,'keep.txt'),'uncommitted user changes');
 const before=git('status','--porcelain');
 const execution={...job(),commit:head,expiresAt:Date.now()+180000};
 // Only the remote network fetch is simulated. Git worktree, Node/npm, build
 // and test actually execute in the isolated local filesystem.
 const execute=(file,args,opts)=>args.includes('fetch')?runner.runProcess(file,['fetch','--no-tags',folder,head],opts):runner.runProcess(file,args,opts);
 let logs='';
 const result=await runCandidate(execution,{folder,storage,repository:repo,tools},{execute,onOutput:s=>{logs=(logs+s).slice(-16000)}});
 assert.equal(result.report.status,'PASS',logs);assert.equal(result.report.steps.length,5);
 assert.equal(await readFile(join(result.directory,'artifact.txt'),'utf8'),'validated');
 assert.equal(await readFile(join(folder,'keep.txt'),'utf8'),'uncommitted user changes');
 assert.equal(git('status','--porcelain'),before);assert.equal(git('rev-parse','HEAD'),head);assert.equal(git('branch','--show-current'),'main');
});
