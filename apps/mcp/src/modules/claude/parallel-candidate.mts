import {createHash} from 'node:crypto';
import {lstat,mkdir,realpath,mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {homedir,tmpdir} from 'node:os';
import {isSha,parallelBarrier,parallelPathsConflict,validPaths} from '@agent/contracts';
import {executable,runCommand,userEnvironment,type Command} from './process.mjs';
import type {ClaudeActivity} from './worker.mjs';
export type ParallelGit=(args:string[])=>Promise<string>;
export interface CandidateStage {branch:string;serializeValidation:<T>(operation:()=>Promise<T>)=>Promise<T>}
const invalid=()=>Error('Parallel candidate scope or base mismatch');
const split=(s:string)=>s?(s.endsWith('\0')?s.slice(0,-1).split('\0'):(()=>{throw invalid()})()):[];
const origin=(s:string)=>/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(s)?.[1];
const binding=(input:ClaudeActivity)=>createHash('sha256').update(JSON.stringify([input.repository,input.branch,input.proposalHash,input.activityId,input.paths])).digest('hex');
const prefix=(input:ClaudeActivity)=>'refs/acc/parallel-candidate/'+input.projectId+'/'+binding(input)+'/';
export const candidateRef=(input:ClaudeActivity)=>prefix(input)+input.base;
export const candidateBranch=(input:ClaudeActivity)=>'acc/candidate/'+input.projectId+'/'+binding(input)+'/'+input.base;
export function createValidationQueue(){
 let tail:Promise<unknown>=Promise.resolve();
 return function serialize<T>(operation:()=>Promise<T>):Promise<T>{
  const next=tail.then(operation);tail=next.catch(()=>{});return next;
 };
}
async function regularEntry(git:ParallelGit,sha:string,path:string){
 const value=await git(['--literal-pathspecs','ls-tree','-r','-z',sha,'--',path]);
 if(value&&!/^100644 blob [a-f0-9]{40}\t[^\r\n\0]+\0$/.test(value))throw invalid();
 return value;
}
async function verifyCandidate(input:ClaudeActivity,base:string,commit:string,git:ParallelGit){
 if(!isSha(base)||!isSha(commit)||!validPaths(input.paths)||parallelBarrier(input.paths)||await git(['show','-s','--format=%P',commit])!==base)throw invalid();
 const paths=split(await git(['diff','--name-only','--no-renames','-z',base,commit]));
 if(!validPaths(paths)||paths.some(p=>!input.paths.includes(p)))throw invalid();
 for(const path of paths){await regularEntry(git,base,path);await regularEntry(git,commit,path)}
 return paths;
}
// Store only fully validated candidate commits. A ref is durable in the local
// repository and cannot authorize publication; the normal ticket is still required.
export async function registerParallelCandidate(input:ClaudeActivity,commit:string,git:ParallelGit,authorize:()=>Promise<void>){
 await verifyCandidate(input,input.base,commit,git);await authorize();
 const ref=candidateRef(input),old=await git(['for-each-ref','--format=%(objectname)',ref]);
 if(old&&old!==commit)throw invalid();
 if(!old)await git(['update-ref',ref,commit,'0'.repeat(40)]);
}
export async function findParallelCandidate(input:ClaudeActivity,git:ParallelGit){
 const raw=await git(['for-each-ref','--format=%(refname) %(objectname)',prefix(input)]);
 if(!raw)return null;
 const eligible:{base:string;commit:string;paths:string[]}[]=[];
 for(const row of raw.split(/\r?\n/)){
  const [ref,commit,...rest]=row.split(' '),base=ref.slice(prefix(input).length);
  if(rest.length||!ref.startsWith(prefix(input))||!isSha(base)||!isSha(commit))throw invalid();
  if(await git(['merge-base',base,input.base])!==base)continue;
  const paths=await verifyCandidate(input,base,commit,git);
  const intervening=split(await git(['diff','--name-only','--no-renames','-z',base,input.base]));
  if(!parallelPathsConflict(input.paths,intervening))eligible.push({base,commit,paths});
 }
 const exact=eligible.filter(x=>x.base===input.base);
 if(exact.length===1)return exact[0];
 if(eligible.length===1)return eligible[0];
 // Never silently discard a conflicting candidate or pay for a replacement.
 throw Error('Parallel candidate no longer matches the integration base; review required');
}
export async function restoreParallelCandidate(input:ClaudeActivity,root:string,git:ParallelGit,authorize:()=>Promise<void>){
 const found=await findParallelCandidate(input,git);if(!found)return [];
 if(await git(['branch','--show-current'])!==input.branch||await git(['rev-parse','HEAD'])!==input.base||await git(['status','--porcelain=v1','--untracked-files=all']))throw invalid();
 for(const path of found.paths){
  let current=root;const pieces=path.split('/');
  for(let i=0;i<pieces.length;i++){
   current=join(current,pieces[i]);let st;
   try{st=await lstat(current)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')break;throw e}
   if(st.isSymbolicLink()||(i===pieces.length-1?!st.isFile():!st.isDirectory()))throw invalid();
  }
 }
 await authorize();
 await git(['--literal-pathspecs','restore','--source='+found.commit,'--worktree','--',...found.paths]);
 const changed=split(await git(['diff','--name-only','--no-renames','-z']));
 const untracked=split(await git(['ls-files','--others','--exclude-standard','-z']));
 if([...new Set([...changed,...untracked])].sort().join('\0')!==[...found.paths].sort().join('\0'))throw invalid();
 // Confirm restored bytes by Git blob hash, including tracked deletions.
 for(const path of found.paths){
  const entry=await regularEntry(git,found.commit,path);
  if(entry){const sha=entry.split(' ')[2].split('\t')[0];if(await git(['hash-object','--',path])!==sha)throw invalid()}
  else {try{await lstat(join(root,path));throw invalid()}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}}
 }
 return found.paths;
}
export async function withParallelGit<T>(folder:string,input:ClaudeActivity,signal:AbortSignal,authorize:()=>Promise<void>,operation:(git:ParallelGit,root:string)=>Promise<T>,command:Command=runCommand){
 const root=await realpath(folder),gitPath=await executable('git'),home=await mkdtemp(join(tmpdir(),'acc-parallel-hooks-'));
 try{
  const git:ParallelGit=async args=>{
   if(signal.aborted||Date.now()>=input.expiresAt)throw Error('Launch stopped or expired');
   const r=await command(gitPath,['-c','core.hooksPath='+home,'-c','core.fsmonitor=false','-c','submodule.recurse=false','-c','protocol.file.allow=never','-c','protocol.ext.allow=never',...args],{cwd:root,env:{...userEnvironment(),GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'},signal,timeout:input.expiresAt-Date.now(),maxBytes:2*1024*1024});
   if(r.code!==0)throw invalid();return args.includes('-z')?r.stdout:r.stdout.trim();
  };
  if(resolve(await git(['rev-parse','--show-toplevel']))!==resolve(root)||origin(await git(['remote','get-url','origin']))!==input.repository||origin(await git(['remote','get-url','--push','origin']))!==input.repository)throw invalid();
  await authorize();return await operation(git,root);
 }finally{await rm(home,{recursive:true,force:true})}
}
export async function prepareParallelWorktree(folder:string,input:ClaudeActivity,signal:AbortSignal,authorize:()=>Promise<void>,command:Command=runCommand,worktreeRoot=join(homedir(),'.agent-trigger-lab','parallel-worktrees')){
 return withParallelGit(folder,input,signal,authorize,async(git,root)=>{
  if(await git(['rev-parse','HEAD'])!==input.base||await git(['status','--porcelain=v1','--untracked-files=all']))throw invalid();
  await git(['fetch','--no-tags','--no-recurse-submodules','origin','refs/heads/'+input.branch]);
  if(await git(['rev-parse','FETCH_HEAD'])!==input.base)throw invalid();
  const branch=candidateBranch(input),key=binding(input).slice(0,24)+'-'+input.base.slice(0,12);
  const parent=join(worktreeRoot,input.projectId);
  await mkdir(parent,{recursive:true,mode:0o700});
  // Never follow a symlink/junction to a different directory.
  if(resolve(await realpath(parent))!==resolve(parent))throw invalid();
  const directory=join(parent,key);
  const refs=await git(['for-each-ref','--format=%(objectname)','refs/heads/'+branch]);
  const listing=split(await git(['worktree','list','--porcelain','-z']));
  const present=listing.some((line,i)=>line==='worktree '+directory.replace(/\\/g,'/')&&listing.slice(i+1,i+4).includes('branch refs/heads/'+branch));
  if(refs){
   if(!isSha(refs)||!present||resolve(await realpath(directory))!==resolve(directory))throw invalid();
  }else{
   try{await lstat(directory);throw invalid()}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
   await authorize();await git(['worktree','add','-b',branch,directory,input.base]);
  }
  return {directory,branch};
 },command);
}
