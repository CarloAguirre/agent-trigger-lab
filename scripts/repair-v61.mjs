import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,mkdirSync,openSync,closeSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {REPO,BRANCH,BASE,FILE,FIX,isRun,isSha,statePath,load,save,transition,evidence,proposal,patch,publicState} from '../src/repair-v61.mjs';
const [command,...args]=process.argv.slice(2);
const gh=(args,input)=>execFileSync('gh',args,{input:input===undefined?undefined:JSON.stringify(input),encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1'}});
const api=(path,method='GET',input)=>JSON.parse(gh(['api','repos/'+REPO+'/'+path,'--method',method,...(input===undefined?[]:['--input','-'])],input));
const head=()=>api('git/ref/heads/'+BRANCH).object.sha;
const show=s=>console.log('[V61] '+JSON.stringify(publicState(s),null,2));
const change=(s,from,to,fields)=>save(transition(s,from,to,fields));
const need=(s,phase)=>{if(s?.phase!==phase)throw Error('Expected '+phase+'; current: '+(s?.phase??'NONE'));};
function collect(id,sha,passing){
 if(!isRun(id)||!isSha(sha))throw Error('Invalid run ID or SHA');
 const run=api('actions/runs/'+id);
 if(String(run.id)!==id||run.head_sha!==sha||run.head_branch!==BRANCH||run.repository?.full_name!==REPO||run.path!=='.github/workflows/ci.yml'||run.run_attempt!==1||!['push','workflow_dispatch'].includes(run.event))throw Error('Unexpected workflow identity');
 if(run.status!=='completed'){console.log('[V61] CI '+run.status+'; run the same command manually after completion.');return null;}
 if(run.conclusion!==(passing?'success':'failure'))throw Error('Unexpected CI conclusion: '+run.conclusion);
 const dir=mkdtempSync(join(tmpdir(),'agent-v61-'));
 try{
  gh(['run','download',id,'--repo',REPO,'--name','ci-report','--dir',dir]);
  const artifact=JSON.parse(readFileSync(join(dir,'ci-report.json'),'utf8'));
  return evidence(run,artifact,gh(['run','view',id,'--repo',REPO,'--log']),id,sha,passing);
 }finally{rmSync(dir,{recursive:true,force:true});}
}
let lock,s;
try{
 mkdirSync(dirname(statePath),{recursive:true,mode:0o700});
 lock=openSync(statePath+'.lock','wx',0o600);
 s=load();
 if(command==='status'&&args.length===0)show(s);
 else if(command==='collect'&&args.length===1&&isRun(args[0])){
  if(!s){
   if(head()!==BASE)throw Error('Fixture branch no longer at expected base');
   s=save({phase:'WAITING_CI',failureRunId:args[0],updatedAt:new Date().toISOString()});
  }
  need(s,'WAITING_CI');
  if(s.failureRunId!==args[0]||head()!==BASE)throw Error('Run or branch changed');
  const report=collect(args[0],BASE,false);
  if(report)s=change(s,'WAITING_CI','FAILURE_DETECTED',{failure:report});
  show(s);
 }else if(command==='analyze'&&args.length===0){
  need(s,'FAILURE_DETECTED');
  s=change(s,'FAILURE_DETECTED','ANALYSIS_REQUESTED');
  show(s);
  console.log('Manually request get_repair_v61 and review the diagnosis. No message is sent automatically.');
 }else if(command==='propose'&&args.length===1){
  need(s,'ANALYSIS_REQUESTED');
  s=change(s,'ANALYSIS_REQUESTED','AWAITING_APPROVAL',{proposal:proposal(BASE,args[0])});
  console.log('Proposed expression: '+s.proposal.expression);
  console.log('Approval digest: '+s.proposal.hash);
  show(s);
 }else if(command==='apply'&&args.length===2&&args[1]==='--approve'){
  need(s,'AWAITING_APPROVAL');
  const p=proposal(BASE,s.proposal.expression);
  if(args[0]!==p.hash||s.proposal.hash!==p.hash||head()!==BASE)throw Error('Approval digest or base mismatch; no write');
  const base=api('git/commits/'+BASE);
  const remote=api('contents/'+FILE+'?ref='+BASE);
  if(remote.encoding!=='base64'||!isSha(remote.sha)||!isSha(base.tree.sha))throw Error('Unexpected base source');
  const source=Buffer.from(remote.content,'base64').toString('utf8');
  const replacement=patch(source,p.expression);
  s=change(s,'AWAITING_APPROVAL','APPLYING');
  try{
   const tree=api('git/trees','POST',{base_tree:base.tree.sha,tree:[{path:FILE,mode:'100644',type:'blob',content:replacement}]});
   const commit=api('git/commits','POST',{message:'fix(v6.1): apply explicitly approved fixture repair',tree:tree.sha,parents:[BASE]});
   if(!isSha(commit.sha))throw Error('Invalid commit response');
   const detail=api('commits/'+commit.sha);
   if(detail.parents?.length!==1||detail.parents[0].sha!==BASE||detail.files?.length!==1||detail.files[0].filename!==FILE||detail.files[0].status!=='modified')throw Error('Commit scope mismatch');
   if(head()!==BASE)throw Error('Branch moved; not publishing');
   const ref=api('git/refs/heads/'+BRANCH,'PATCH',{sha:commit.sha,force:false});
   if(ref.object.sha!==commit.sha)throw Error('Unexpected published ref');
   s=change(s,'APPLYING','PATCH_APPLIED',{patchSha:commit.sha});
  }catch(e){s=change(s,'APPLYING','STOPPED');throw e;}
  show(s);
 }else if(command==='verify'&&args.length===1&&isRun(args[0])){
  if(s?.phase==='PATCH_APPLIED')s=change(s,'PATCH_APPLIED','VERIFYING',{verificationRunId:args[0]});
  need(s,'VERIFYING');
  if(s.verificationRunId!==args[0]||head()!==s.patchSha)throw Error('Verification run or branch changed');
  const report=collect(args[0],s.patchSha,true);
  if(report)s=change(s,'VERIFYING','COMPLETED',{verification:report});
  show(s);
 }else throw Error('Commands: status | collect <run> | analyze | propose "<expression>" | apply <digest> --approve | verify <run>');
}catch(e){console.error('[V61] STOP: '+e.message);process.exitCode=1;}
finally{if(lock!==undefined){closeSync(lock);rmSync(statePath+'.lock',{force:true});}}
