'use strict';
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const {existsSync}=require('node:fs');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const sha=/^[a-f0-9]{40}$/;
const repoPattern=/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const stepNames=['fetch','checkout','install','build','test'];
function repositoryFromOrigin(value){
 const match=/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(value.trim());
 return match&&repoPattern.test(match[1])&&!match[1].split('/').some(x=>x==='.'||x==='..')?match[1]:null;
}
function validJob(j,repository,now=Date.now()){
 if(!j||typeof j!=='object'||Array.isArray(j))return false;
 const keys=['projectId','executionId','proposalHash','activityId','repository','branch','commit','runId','expiresAt','jobId','profile'];
 return Object.keys(j).length===keys.length&&keys.every(k=>Object.hasOwn(j,k))&&
 [j.projectId,j.executionId,j.jobId].every(x=>typeof x==='string'&&uuid.test(x))&&
 typeof j.proposalHash==='string'&&/^[a-f0-9]{64}$/.test(j.proposalHash)&&
 typeof j.activityId==='string'&&j.activityId.length>0&&j.activityId.length<=200&&
 j.repository===repository&&repoPattern.test(repository)&&(j.branch==='experiment/project-'+j.projectId||j.branch==='experiment/integration-'+j.projectId||typeof j.branch==='string'&&j.branch.startsWith('experiment/candidate-'+j.projectId+'/')&&/^[a-f0-9]{64}$/.test(j.branch.slice(('experiment/candidate-'+j.projectId+'/').length)))&&
 typeof j.commit==='string'&&sha.test(j.commit)&&typeof j.runId==='string'&&/^\d+$/.test(j.runId)&&
 Number.isSafeInteger(j.expiresAt)&&j.expiresAt>now&&j.expiresAt<=now+600000&&j.profile==='npm-build-test';
}
function findExecutable(name,env=process.env){
 const file=process.platform==='win32'?name+'.exe':name;
 for(const dir of (env.PATH||env.Path||'').split(path.delimiter)){
  if(!path.isAbsolute(dir))continue;
  const candidate=path.join(dir,file);if(existsSync(candidate))return candidate;
 }
 throw Error('Executable not found: '+name);
}
async function resolveTools(){
 const git=await fs.realpath(findExecutable('git')),node=await fs.realpath(findExecutable('node'));
 const dir=path.dirname(node);
 const candidates=[path.join(dir,'node_modules','npm','bin','npm-cli.js'),path.resolve(dir,'../lib/node_modules/npm/bin/npm-cli.js'),path.resolve(dir,'../share/nodejs/npm/bin/npm-cli.js'),path.resolve(dir,'../share/nodejs/npm/bin/npm-cli.cjs')];
 const cli=candidates.find(p=>existsSync(p));if(!cli)throw Error('npm CLI not found alongside Node');
 return {git,node,npm:await fs.realpath(cli)};
}
function stopTree(child){
 if(!child.pid)return;
 try{
  if(process.platform==='win32'){
   const systemRoot=process.env.SystemRoot||process.env.WINDIR||'C:\\Windows';
   const kill=spawn(path.join(systemRoot,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore',shell:false});
   kill.on('error',()=>{try{child.kill()}catch{}});
  }else process.kill(-child.pid,'SIGKILL');
 }catch{try{child.kill()}catch{}}
}
function runProcess(file,args,{cwd,env,signal,timeout=120000,onOutput=()=>{}}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(Error('Cancelled'));
  let output='',settled=false,termination=false;
  const child=spawn(file,args,{cwd,env,windowsHide:true,shell:false,detached:process.platform!=='win32',stdio:['ignore','pipe','pipe']});
  const stop=()=>{termination=true;stopTree(child)};
  const timer=setTimeout(stop,Math.max(1,timeout));
  const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',stop)};
  signal?.addEventListener('abort',stop,{once:true});
  if(signal?.aborted)stop();
  child.stdout.on('data',chunk=>{const s=String(chunk);output=(output+s).slice(-65536);onOutput(s)});
  child.stderr.on('data',chunk=>onOutput(String(chunk)));
  child.once('error',e=>{if(!settled){settled=true;cleanup();reject(e)}});
  child.once('close',code=>{if(!settled){settled=true;cleanup();resolve({exitCode:termination||!Number.isInteger(code)?1:Math.min(255,Math.max(0,code)),output})}});
 });
}
// The npm profile deliberately omits inherited secret-bearing environment
// variables. This is not a security sandbox; repository trust is required.
function buildEnvironment(home,env=process.env){
 const out={};const allowed=new Set(['path','systemroot','windir','comspec','pathext','lang','lc_all','number_of_processors','processor_architecture']);
 for(const [key,value] of Object.entries(env))if(allowed.has(key.toLowerCase())&&typeof value==='string')out[key]=value;
 return {...out,HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,TEMP:home,TMP:home,TMPDIR:home,
  CI:'true',NPM_CONFIG_USERCONFIG:path.join(home,'npmrc'),NPM_CONFIG_GLOBALCONFIG:path.join(home,'global-npmrc'),NPM_CONFIG_CACHE:path.join(home,'npm-cache'),NPM_CONFIG_AUDIT:'false',NPM_CONFIG_FUND:'false'};
}
function gitEnvironment(){return {...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'};}
const gitFlags=hooks=>['-c','core.hooksPath='+hooks,'-c','core.fsmonitor=false','-c','submodule.recurse=false','-c','protocol.file.allow=never','-c','protocol.ext.allow=never'];
async function inspectWorkspace(folder,tools,execute=runProcess){
 const cwd=await fs.realpath(folder),opts={cwd,env:gitEnvironment(),timeout:15000};
 const top=await execute(tools.git,['rev-parse','--show-toplevel'],opts);
 if(top.exitCode!==0||path.resolve(top.output.trim())!==path.resolve(cwd))throw Error('Open the repository root as a local folder');
 const origin=await execute(tools.git,['remote','get-url','origin'],opts);
 const repository=origin.exitCode===0?repositoryFromOrigin(origin.output):null;
 if(!repository)throw Error('Only a GitHub origin without embedded credentials is supported');
 return {folder:cwd,repository};
}
async function runCandidate(job,config,{signal,execute=runProcess,onOutput=()=>{},onStep=()=>{}}={}){
 if(!validJob(job,config.repository))throw Error('Invalid or expired CD job');
 const steps=[],candidate=path.join(config.storage,'candidates',job.jobId),home=path.join(config.storage,'profiles',job.jobId),hooks=path.join(home,'empty-hooks');
 await fs.mkdir(path.dirname(candidate),{recursive:true});await fs.mkdir(hooks,{recursive:true});
 const git=(args,cwd=config.folder)=>command(config.tools.git,[...gitFlags(hooks),...args],cwd,gitEnvironment());
 const npm=(args)=>command(config.tools.node,[config.tools.npm,...args],candidate,buildEnvironment(home));
 async function command(file,args,cwd,env){
  if(signal?.aborted||Date.now()>=job.expiresAt)throw Error('Cancelled');
  return execute(file,args,{cwd,env,signal,timeout:Math.min(180000,job.expiresAt-Date.now()),onOutput});
 }
 async function requireSuccess(result){if(result.exitCode!==0)throw Object.assign(Error('Command failed'),{exitCode:result.exitCode});return result.output.trim()}
 async function step(name,fn){
  onStep(name);const started=performance.now();let exitCode=0;
  try{await fn()}catch(e){exitCode=Number.isInteger(e?.exitCode)&&e.exitCode>0&&e.exitCode<=255?e.exitCode:1;onOutput('\n'+name+' failed or cancelled.\n')}
  steps.push({name,exitCode,durationMs:Math.min(600000,Math.round(performance.now()-started))});
  return exitCode===0;
 }
 const tasks=[
  async()=>{const actual=await inspectWorkspace(config.folder,config.tools,execute);if(actual.repository!==job.repository)throw Error('Origin changed');
   await requireSuccess(await git(['fetch','--no-tags','--no-recurse-submodules','origin','refs/heads/'+job.branch]));
   const fetched=await requireSuccess(await git(['rev-parse','--verify','FETCH_HEAD']));if(fetched!==job.commit)throw Error('Remote SHA changed');},
  async()=>{if(existsSync(candidate))throw Error('Candidate already exists');
   await requireSuccess(await git(['worktree','add','--detach',candidate,job.commit]));
   const head=await requireSuccess(await git(['rev-parse','HEAD'],candidate));if(head!==job.commit)throw Error('Checkout SHA mismatch');},
  async()=>{const locked=existsSync(path.join(candidate,'package-lock.json'));
   if(!locked)onOutput('\nNo lockfile: approved synthetic npm install profile is not reproducible.\n');
   await requireSuccess(await npm([locked?'ci':'install','--ignore-scripts','--no-audit','--no-fund',...(!locked?['--package-lock=false']:[])]));},
  async()=>{await requireSuccess(await npm(['--ignore-scripts','run','build']));},
  async()=>{await requireSuccess(await npm(['--ignore-scripts','test']));
   const head=await requireSuccess(await git(['rev-parse','HEAD'],candidate));if(head!==job.commit)throw Error('Candidate SHA changed');}
 ];
 for(let i=0;i<tasks.length;i++)if(!await step(stepNames[i],tasks[i]))break;
 const status=steps.length===stepNames.length&&steps.every(s=>s.exitCode===0)?'PASS':'FAIL';
 return {report:{jobId:job.jobId,commit:job.commit,steps,status},directory:existsSync(candidate)?candidate:null};
}
module.exports={repositoryFromOrigin,validJob,buildEnvironment,resolveTools,inspectWorkspace,runCandidate,runProcess};
