import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createClaudeWorker} from '../apps/mcp/dist/modules/claude/worker.mjs';
import {prepareParallelWave} from '../apps/mcp/dist/modules/claude/parallel-wave.mjs';
import {executable,runCommand} from '../apps/mcp/dist/modules/claude/process.mjs';
import {matchesClaudeLocalEvidence} from '@agent/contracts';
// Real Git worktrees, real npm install/build/test, mocked provider invocations.
// Remote is a fixture-only bare repository; no GitHub or paid model traffic.
test('two writers overlap; each candidate is validated locally then integrated and pushed in order without more AI',{timeout:240000},async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'acc-wave-'))),repo=join(root,'repo'),remote=join(root,'remote.git');
 t.after(()=>rm(root,{recursive:true,force:true}));await mkdir(repo);
 const gitPath=await executable('git'),nodePath=await executable('node');
 const run=(cwd,args)=>execFileSync(gitPath,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const projectId='12345678-1234-1234-1234-123456789abc',branch='experiment/project-'+projectId,repository='Example/sandbox';
 run(root,['init','--bare',remote]);run(repo,['init','-b',branch]);run(repo,['config','user.email','acc@example.invalid']);run(repo,['config','user.name','ACC']);run(repo,['config','core.autocrlf','false']);
 await mkdir(join(repo,'src'));await mkdir(join(repo,'test'));
 await writeFile(join(repo,'src/a.ts'),'a');await writeFile(join(repo,'src/b.ts'),'b');
 await writeFile(join(repo,'test/basic.test.mjs'),"import test from 'node:test';test('baseline',()=>{});");
 await writeFile(join(repo,'package.json'),JSON.stringify({name:'acc-parallel-fixture',version:'1.0.0',scripts:{build:'node --check test/basic.test.mjs',test:'node --test test/basic.test.mjs'}}));
 run(repo,['add','.']);run(repo,['commit','-m','base']);const base=run(repo,['rev-parse','HEAD']);
 run(repo,['branch','main',base]);run(repo,['push',remote,'HEAD:refs/heads/'+branch]);run(repo,['remote','add','origin','https://github.com/'+repository+'.git']);
 const events=[],proofs=[],modelCalls=[];let peak=0,active=0,release;const rendezvous=new Promise(r=>release=r);
 const command=async(file,args,o)=>{
  if(args.includes('--print')){
   const allowed=args[args.indexOf('--allowedTools')+1],match=/Write\(\.\/(src\/[ab]\.ts)\)/.exec(allowed);assert.ok(match);
   modelCalls.push(match[1]);active++;peak=Math.max(peak,active);if(active===2)release();
   let timer;try{await Promise.race([rendezvous,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('writers did not overlap')),60000))]);}finally{clearTimeout(timer)}
   await writeFile(join(o.cwd,match[1]),'implemented '+match[1]);active--;
   const sessionId=args[args.indexOf('--session-id')+1];
   return {code:0,stdout:JSON.stringify({type:'result',subtype:'success',is_error:false,session_id:sessionId,result:'done'}),stderr:''};
  }
  if(file===gitPath&&args.includes('origin')&&(args.includes('fetch')||args.includes('push'))){
   const index=args.indexOf(args.includes('fetch')?'fetch':'push');
   const rewritten=[...args.slice(0,index),'-c','protocol.file.allow=always',...args.slice(index).map(x=>x==='origin'?remote:x)];
   return runCommand(file,rewritten,o);
  }
  return runCommand(file,args,o);
 };
 const worker=folder=>createClaudeWorker(folder,command,async name=>name==='claude'?nodePath:executable(name));
 const task=id=>({id,wbs:id,title:id,description:id,mode:'AGENT',paths:['src/'+id+'.ts'],dependencies:[],blockers:[],acceptance:['test'],principles:['prove-it-works']});
 const input={schema:2,projectId,proposalHash:'a'.repeat(64),repository,branch,base,activityId:'a',paths:task('a').paths,activity:task('a'),parallelActivities:[task('b')],maxActivities:2,expiresAt:Date.now()+170000};
 const signal=new AbortController().signal,authorize=async()=>{},emit=(m,a)=>events.push([m,a]);
 const opts={folder:repo,primary:input,capacity:2,signal,authorize,worker,emit,efficiency:'BALANCED',postgres:false,command,worktreeRoot:join(root,'worktrees')};
 assert.equal(await prepareParallelWave(opts),true);assert.equal(peak,2);assert.equal(modelCalls.length,2);
 assert.equal(run(remote,['rev-parse','refs/heads/'+branch]),base);assert.equal(await readFile(join(repo,'src/a.ts'),'utf8'),'a');
 const first=await worker(repo).develop(input,signal,authorize,p=>proofs.push(p),m=>emit(m,'a'),2,'BALANCED',false,undefined,true);
 const secondInput={...input,activityId:'b',paths:task('b').paths,activity:task('b'),base:first.commit,maxActivities:1};delete secondInput.parallelActivities;
 run(repo,['switch','main']);assert.equal(run(repo,['rev-parse','HEAD']),base);
 assert.equal(await prepareParallelWave({...opts,primary:secondInput}),true);
 const second=await worker(repo).develop(secondInput,signal,authorize,p=>proofs.push(p),m=>emit(m,'b'),2,'BALANCED',false,undefined,true);
 assert.equal(run(repo,['branch','--show-current']),branch);assert.equal(run(repo,['rev-parse','main']),base);
 assert.equal(modelCalls.length,2);assert.equal(proofs.length,2);assert.equal(run(repo,['show','-s','--format=%P',first.commit]),base);assert.equal(run(repo,['show','-s','--format=%P',second.commit]),first.commit);
 assert.equal(run(remote,['rev-parse','refs/heads/'+branch]),second.commit);
 assert.equal(await readFile(join(repo,'src/a.ts'),'utf8'),'implemented src/a.ts');assert.equal(await readFile(join(repo,'src/b.ts'),'utf8'),'implemented src/b.ts');
 assert.ok(matchesClaudeLocalEvidence(proofs[1],{projectId,activityId:'b',proposalHash:input.proposalHash,repository,branch,base:first.commit,commit:second.commit}));
 assert.ok(events.some(([m,a])=>a==='b'&&m.includes('Agente 02 | RUNNING')));
 // Real Git and npm checks on a mechanical activity: no Claude, no new
 // commit, no push. Evidence is distinct even though the SHA already exists.
 const marker='ACC_VERIFY_EXISTING: build,test',verification={...task('a'),id:'verify',wbs:'verify',description:marker,objective:marker,validation:marker,acceptance:['npm run build','npm test']};
 const verificationInput={...secondInput,activityId:'verify',activity:verification,paths:verification.paths,base:second.commit};
 run(repo,['switch','main']);
 const verified=await worker(repo).develop(verificationInput,signal,authorize,p=>proofs.push(p),m=>emit(m,'verify'),2,'BALANCED',false);
 assert.equal(verified.commit,second.commit);assert.equal(verified.attempts,0);assert.equal(modelCalls.length,2);assert.equal(proofs.length,3);
 assert.ok(matchesClaudeLocalEvidence(proofs[2],{projectId,activityId:'verify',proposalHash:input.proposalHash,repository,branch,base:second.commit,commit:second.commit,verificationOnly:true}));
 assert.equal(run(repo,['rev-parse','HEAD']),second.commit);assert.equal(run(remote,['rev-parse','refs/heads/'+branch]),second.commit);
 assert.ok(events.some(([m,a])=>a==='verify'&&m.includes('sin Claude, sin commit, sin push')));
 // Stop during an actual worker invocation: Git/npm are real, only Claude
 // is mocked. Resume must see the existing bytes and no premature push.
 const pauseTask={...task('a'),id:'pause',wbs:'pause'};
 const pausedInput={...secondInput,base:second.commit,activityId:'pause',activity:pauseTask,paths:pauseTask.paths,expiresAt:Date.now()+120000};
 const abort=new AbortController(),pauseEvents=[];let writerCalls=0;
 const pauseCommand=async(file,args,o)=>{
  if(!args.includes('--print'))return command(file,args,o);
  writerCalls++;
  if(writerCalls===1){
   await writeFile(join(o.cwd,'src/a.ts'),'partial output');
   abort.abort();throw Error('Command cancelled');
  }
  assert.equal(await readFile(join(o.cwd,'src/a.ts'),'utf8'),'partial output');
  assert.match(o.input,/Implementación interrumpida por Stop/);
  await writeFile(join(o.cwd,'src/a.ts'),'finished output');
  return {code:0,stdout:JSON.stringify({type:'result',subtype:'success',is_error:false,session_id:args[args.indexOf('--session-id')+1],result:'done'}),stderr:''};
 };
 const pauseWorker=createClaudeWorker(repo,pauseCommand,async name=>name==='claude'?nodePath:executable(name));
 const onPauseProof=p=>proofs.push(p),pauseEmit=m=>pauseEvents.push(m);
 await assert.rejects(pauseWorker.develop(pausedInput,abort.signal,authorize,onPauseProof,pauseEmit),/Command cancelled/);
 assert.equal(run(remote,['rev-parse','refs/heads/'+branch]),second.commit);
 assert.equal(proofs.length,3);
 assert.ok(pauseEvents.some(m=>m.includes('Checkpoint de pausa persistido')));
 assert.equal(await readFile(join(repo,'src/a.ts'),'utf8'),'partial output');
 const resumed=await pauseWorker.develop({...pausedInput,expiresAt:Date.now()+120000},new AbortController().signal,authorize,onPauseProof,pauseEmit);
 assert.equal(writerCalls,2);assert.equal(proofs.length,4);
 assert.equal(run(remote,['rev-parse','refs/heads/'+branch]),resumed.commit);
 assert.equal(await readFile(join(repo,'src/a.ts'),'utf8'),'finished output');
 assert.equal(run(repo,['rev-parse','main']),base);

});
