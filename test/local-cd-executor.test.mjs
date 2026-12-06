import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,realpath,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import runner from '../extensions/acc-connector/runner.cjs';
const {repositoryFromOrigin,validJob,buildEnvironment,runCandidate}=runner;
const projectId='12345678-1234-1234-1234-123456789abc',jobId='12345678-1234-1234-1234-123456789abd',commit='a'.repeat(40),repo='Example/sandbox';
const job=()=>({projectId,executionId:projectId,proposalHash:'c'.repeat(64),activityId:'alpha',repository:repo,branch:'experiment/project-'+projectId,commit,runId:'1',expiresAt:Date.now()+120000,jobId,profile:'npm-build-test'});
test('Connector recognizes only credential-free GitHub origins and exact bounded jobs',()=>{
 for(const origin of ['https://github.com/Example/sandbox.git','git@github.com:Example/sandbox.git','ssh://git@github.com/Example/sandbox'])assert.equal(repositoryFromOrigin(origin),repo);
 for(const origin of ['https://token@github.com/Example/sandbox.git','https://github.com.evil/Example/sandbox','file:///tmp/repo','git@github.com:../sandbox','https://github.com/Example/sandbox/extra'])assert.equal(repositoryFromOrigin(origin),null);
 assert.ok(validJob(job(),repo));assert.ok(!validJob({...job(),command:'echo unsafe'},repo));assert.ok(!validJob({...job(),branch:'main'},repo));assert.ok(!validJob(job(),'Other/repo'));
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
 const before=calls.length;mismatch=true;
 const fail=await runCandidate({...job(),jobId:'12345678-1234-1234-1234-123456789abe'},{folder,storage,repository:repo,tools},{execute});
 assert.equal(fail.report.status,'FAIL');assert.deepEqual(fail.report.steps.map(s=>s.name),['fetch']);
 assert.ok(!calls.slice(before).some(c=>c.args.includes('worktree')));
});
