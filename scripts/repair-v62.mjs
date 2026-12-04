import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,renameSync,openSync,closeSync,rmSync,mkdtempSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';
import {REPO,sha,runId,taskId,task,gitBlob,correlate,validateProposal,move,publicState} from '../src/repair-v62.mjs';
const [cmd,id,...args]=process.argv.slice(2);
const root=join(homedir(),'.agent-trigger-lab','v62');
const gh=(args,input)=>execFileSync('gh',args,{input:input===undefined?undefined:JSON.stringify(input),encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1'}});
const api=(path,method='GET',input)=>JSON.parse(gh(['api','repos/'+REPO+'/'+path,'--method',method,...(input===undefined?[]:['--input','-'])],input));
const readJson=path=>{const b=readFileSync(path);if(b.length>1048576)throw Error('JSON exceeds limit');return JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''));};
let lock,file,s;
const save=v=>{writeFileSync(file+'.tmp',JSON.stringify(v,null,2)+'\n',{mode:0o600});renameSync(file+'.tmp',file);return v;};
const phase=p=>{if(s?.phase!==p)throw Error('Expected '+p+'; got '+s?.phase);};
const advance=(to,fields)=>s=save(move(s,to,fields));
const head=t=>api('git/ref/heads/'+t.branch).object.sha;
const checkHead=(t,expected)=>{if(head(t)!==expected)throw Error('Branch moved; stop');};
function sources(t){
 const commit=api('git/commits/'+t.base);
 const tree=api('git/trees/'+commit.tree.sha+'?recursive=1');
 if(tree.truncated)throw Error('Truncated base tree');
 return Object.fromEntries(t.paths.map(path=>{
 const entry=tree.tree.find(e=>e.path===path);
 if(entry?.type!=='blob'||entry.mode!=='100644'||!sha(entry.sha)||entry.size>16384)throw Error('Not a bounded regular source file: '+path);
 const f=api('contents/'+path+'?ref='+t.base);
 if(f.type!=='file'||f.encoding!=='base64'||f.sha!==entry.sha)throw Error('Source identity mismatch');
 const content=Buffer.from(f.content,'base64').toString('utf8');
 if(gitBlob(content)!==f.sha||content.includes('\0'))throw Error('Source encoding mismatch');
 return [path,{sha:f.sha,content}];
 }));
}
function collect(t,id,commit,passing){
 if(!runId(id)||!sha(commit))throw Error('Invalid CI identity');
 const run=api('actions/runs/'+id);
 if(String(run.id)!==id||run.head_sha!==commit||run.head_branch!==t.branch||run.repository?.full_name!==REPO||run.path!=='.github/workflows/ci.yml'||run.run_attempt!==1||!['push','workflow_dispatch'].includes(run.event))throw Error('Unexpected run identity');
 if(run.status!=='completed'){console.log('[V62] CI '+run.status+'; inspect again manually');return null;}
 if(run.conclusion!==(passing?'success':'failure'))throw Error('Unexpected CI conclusion: '+run.conclusion);
 const dir=mkdtempSync(join(tmpdir(),'agent-v62-'));
 try{
 gh(['run','download',id,'--repo',REPO,'--name','ci-report','--dir',dir]);
 return correlate(t,run,readJson(join(dir,'ci-report.json')),gh(['run','view',id,'--repo',REPO,'--log']),id,commit,passing);
 }finally{rmSync(dir,{recursive:true,force:true});}
}
function preview(p,src){
 for(const c of p.changes){
 console.log('\n=== '+c.path+' BEFORE '+c.beforeSha+' ===\n'+src[c.path].content+'\n=== AFTER '+c.afterSha+' ===\n'+c.content);
 }
 console.log('Approval digest: '+p.hash);
}
try{
 if(!taskId(id))throw Error('Usage: repair:v62 -- <command> <task-id> [args]');
 mkdirSync(root,{recursive:true,mode:0o700});
 file=join(root,id+'.json');lock=openSync(file+'.lock','wx',0o600);
 try{s=readJson(file);}catch(e){if(e.code!=='ENOENT')throw e;}
 if(cmd==='init'&&args.length===1){
 if(s)throw Error('Task already exists');
 const t=task(readJson(args[0]));if(t.id!==id)throw Error('Task ID mismatch');checkHead(t,t.base);
 s=save({task:t,phase:'WAITING_CI',audit:[{from:null,to:'WAITING_CI',at:new Date().toISOString()}]});
 }else{
 if(!s)throw Error('Unknown task');const t=task(s.task);if(t.id!==id)throw Error('State task mismatch');
 if(cmd==='status'&&args.length===0){}
 else if(cmd==='collect'&&args.length===1){
 phase('WAITING_CI');checkHead(t,t.base);
 const r=collect(t,args[0],t.base,false);if(r)advance('FAILURE_DETECTED',{failure:r});
 }else if(cmd==='context'&&args.length===0){
 phase('FAILURE_DETECTED');checkHead(t,t.base);const src=sources(t);
 advance('ANALYSIS_REQUESTED',{sources:src});
 console.log(JSON.stringify({task:t,failure:s.failure,sources:src,proposalSchema:{taskId:t.id,base:t.base,changes:[{path:'allowed path',beforeSha:'source sha',content:'complete replacement source'}]}},null,2));
 console.log('Review and share synthetic context manually; do not send credentials or arbitrary logs.');
 }else if(cmd==='propose'&&args.length===1){
 phase('ANALYSIS_REQUESTED');checkHead(t,t.base);
 const p=validateProposal(t,s.sources,readJson(args[0]));advance('AWAITING_APPROVAL',{proposal:p});preview(p,s.sources);
 }else if(cmd==='review'&&args.length===0){
 phase('AWAITING_APPROVAL');preview(s.proposal,s.sources);
 }else if(cmd==='apply'&&args.length===2&&args[1]==='--approve'){
 phase('AWAITING_APPROVAL');checkHead(t,t.base);
 const current=sources(t);
 const p=validateProposal(t,current,{taskId:id,base:t.base,changes:s.proposal.changes.map(({path,beforeSha,content})=>({path,beforeSha,content}))});
 if(p.hash!==s.proposal.hash||p.hash!==args[0])throw Error('Approval digest mismatch');
 advance('APPLYING');
 try{
 const base=api('git/commits/'+t.base);
 const tree=api('git/trees','POST',{base_tree:base.tree.sha,tree:p.changes.map(c=>({path:c.path,mode:'100644',type:'blob',content:c.content}))});
 const commit=api('git/commits','POST',{message:'fix(v6.2): approved task '+id,tree:tree.sha,parents:[t.base]});
 if(!sha(commit.sha))throw Error('Invalid commit response');
 const detail=api('commits/'+commit.sha);
 if(detail.parents?.length!==1||detail.parents[0].sha!==t.base||detail.files?.length!==p.changes.length||!p.changes.every(c=>detail.files.some(f=>f.filename===c.path&&f.status==='modified'&&f.sha===c.afterSha)))throw Error('Commit scope/content mismatch');
 checkHead(t,t.base);
 const ref=api('git/refs/heads/'+t.branch,'PATCH',{sha:commit.sha,force:false});
 if(ref.object.sha!==commit.sha)throw Error('Unexpected ref result');
 advance('PATCH_APPLIED',{patchSha:commit.sha});
 }catch(e){advance('STOPPED');throw e;}
 }else if(cmd==='verify'&&args.length===1&&runId(args[0])){
 if(s.phase==='PATCH_APPLIED')advance('VERIFYING',{verificationRunId:args[0]});
 phase('VERIFYING');if(s.verificationRunId!==args[0])throw Error('Verification run changed');checkHead(t,s.patchSha);
 const r=collect(t,args[0],s.patchSha,true);if(r)advance('COMPLETED',{verification:r});
 }else throw Error('Commands: init | collect | context | propose | review | apply | verify | status');
 }
 console.log('[V62] '+JSON.stringify(publicState(s),null,2));
}catch(e){console.error('[V62] STOP: '+e.message);process.exitCode=1;}
finally{if(lock!==undefined){closeSync(lock);rmSync(file+'.lock',{force:true});}}
