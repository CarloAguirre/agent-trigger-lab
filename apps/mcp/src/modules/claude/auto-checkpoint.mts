import {createHash} from 'node:crypto';
import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {isSha,validPaths} from '@agent/contracts';
import type {ClaudeActivity} from './worker.mjs';
import {testPath} from './tdd-recovery.mjs';
type Git=(args:string[])=>Promise<string>;
type CompletePhase='tdd'|'implementation';
type Phase=CompletePhase|'tdd-partial'|'implementation-partial';
const isTdd=(phase:Phase)=>phase==='tdd'||phase==='tdd-partial';
const partialOf=(phase:CompletePhase):Phase=>phase==='tdd'?'tdd-partial':'implementation-partial';
const invalid=()=>Error('Automatic checkpoint does not match authorized scope or local changes');
class CheckpointUnsupported extends Error{}
const split=(s:string)=>s?(s.endsWith('\0')?s.slice(0,-1).split('\0'):(()=>{throw invalid()})()):[];
export function autoCheckpointPrefix(input:ClaudeActivity){
 const digest=createHash('sha256').update(JSON.stringify([input.repository,input.branch,input.proposalHash,input.activityId,input.paths])).digest('hex');
 return 'refs/acc/auto-checkpoint/'+input.projectId+'/'+input.base+'/'+digest;
}
// A temporary index is exclusively owned by ACC. Saving a checkpoint never
// changes the actual index, HEAD, working files, or user's stash.
export function createAutoCheckpoint(input:ClaudeActivity,root:string,git:Git,indexGit:Git,authorize:()=>Promise<void>){
 const prefix=autoCheckpointPrefix(input),ref=(p:Phase)=>prefix+'/'+p;
 async function regular(path:string,absent=false){
  let current=root;const parts=path.split('/');
  for(let i=0;i<parts.length;i++){
   current=join(current,parts[i]);let st;
   try{st=await lstat(current)}catch(e){if(absent&&(e as NodeJS.ErrnoException).code==='ENOENT')return;throw invalid()}
   if(st.isSymbolicLink()||(i===parts.length-1?!st.isFile():!st.isDirectory()))throw invalid();
  }
 }
 async function currentPaths(allowed:readonly string[]){
  if(await git(['branch','--show-current'])!==input.branch||await git(['rev-parse','HEAD'])!==input.base)throw invalid();
  const rows=split(await git(['status','--porcelain=v1','-z','--untracked-files=all','--no-renames']));
  const paths=rows.map(row=>{if(!/^(?: M| D|\?\?) /.test(row))throw invalid();return row.slice(3)});
  if(!paths.length)return [];
  if(!validPaths(paths)||paths.some(p=>!allowed.includes(p)))throw invalid();
  if(rows.some(row=>row.startsWith(' D ')))throw new CheckpointUnsupported('Deletion not supported by automatic checkpoint');
  for(const p of paths)await regular(p);
  return paths;
 }
 async function entry(tree:string,path:string){
  const value=await git(['--literal-pathspecs','ls-tree','-r','-z',tree,'--',path]);
  if(value&&!/^100644 blob [a-f0-9]{40}\t[^\r\n\0]+\0$/.test(value))throw new CheckpointUnsupported('Nonregular Git mode not supported by automatic checkpoint');
  return value;
 }
 async function treePaths(tree:string,allowed:readonly string[]){
  if(!isSha(tree))throw invalid();
  const paths=split(await git(['diff','--name-only','--no-renames','-z',input.base,tree]));
  if(!validPaths(paths)||paths.some(p=>!allowed.includes(p)))throw invalid();
  for(const p of paths){await entry(input.base,p);if(!await entry(tree,p))throw invalid()}
  return paths;
 }
 async function snapshot(allowed:readonly string[]){
  const paths=await currentPaths(allowed);if(!paths.length)return null;
  await indexGit(['read-tree',input.base]);
  await indexGit(['--literal-pathspecs','add','--',...paths]);
  const tree=await indexGit(['write-tree']);
  const verified=await treePaths(tree,allowed);
  if(verified.length!==paths.length||verified.some(p=>!paths.includes(p)))throw invalid();
  return {tree,paths};
 }
 async function lookup(phase:Phase){
  const tree=await git(['for-each-ref','--format=%(objectname)',ref(phase)]);if(!tree)return null;
  return {tree,paths:await treePaths(tree,isTdd(phase)?input.paths.filter(testPath):input.paths)};
 }
 async function save(phase:Phase){
  await authorize();
  let candidate:Awaited<ReturnType<typeof snapshot>>;
  try{candidate=await snapshot(isTdd(phase)?input.paths.filter(testPath):input.paths)}catch(e){if(e instanceof CheckpointUnsupported)return false;throw e}
  if(!candidate)return false;
  const old=await lookup(phase);
  await authorize();
  await git(['update-ref',ref(phase),candidate.tree,old?.tree??'0'.repeat(40)]);
  if(phase==='tdd'||phase==='implementation'){
   const partial=await lookup(partialOf(phase));
   if(partial){await authorize();await git(['update-ref','-d',ref(partialOf(phase)),partial.tree]);}
  }
  return true;
 }
 // Host-only recovery after an already-started writer has drained.
 // No checkout, stash, commit or push is performed here.
 async function saveInterrupted(phase:CompletePhase){
  let candidate:Awaited<ReturnType<typeof snapshot>>;
  try{candidate=await snapshot(isTdd(phase)?input.paths.filter(testPath):input.paths)}catch(e){if(e instanceof CheckpointUnsupported)return false;throw e}
  if(!candidate)return false;
  const complete=await lookup(phase),partialPhase=partialOf(phase),old=await lookup(partialPhase);
  if(complete?.tree===candidate.tree){
   if(old)await git(['update-ref','-d',ref(partialPhase),old.tree]);
   return true;
  }
  if(old?.tree!==candidate.tree)await git(['update-ref',ref(partialPhase),candidate.tree,old?.tree??'0'.repeat(40)]);
  return true;
 }
 async function has(phase:Phase){return !!await lookup(phase);}
 async function preserveRecognizedDirty(){
  // Only a fresh Play can perform this. Unknown edits, staged files, deletes,
  // mode changes and divergent branches are never automatically adopted.
  const candidate=await snapshot(input.paths);if(!candidate)return false;
  const known=await lookup('implementation-partial')??await lookup('implementation')??await lookup('tdd-partial')??await lookup('tdd');
  if(!known||known.tree!==candidate.tree)throw invalid();
  await authorize();
  // Retain an additional stash, never pop/drop or reset. Exact pathspecs only.
  const old=await git(['for-each-ref','--format=%(objectname)','refs/stash']);
  await git(['--literal-pathspecs','stash','push','--include-untracked','-m','ACC automatic checkpoint '+input.base.slice(0,7),'--',...candidate.paths]);
  const stash=await git(['for-each-ref','--format=%(objectname)','refs/stash']);
  if(!isSha(stash)||stash===old||await git(['status','--porcelain=v1','--untracked-files=all']))throw invalid();
  const parents=(await git(['rev-list','--parents','-n','1',stash])).split(' ');
  if(parents.length!==4||parents[1]!==input.base||await git(['diff','--name-only','-z',input.base,parents[2]]))throw invalid();
  for(const p of candidate.paths){
   const original=await entry(input.base,p),saved=await entry(original?stash:parents[3],p);
   if(saved!==await entry(candidate.tree,p))throw invalid();
  }
  return true;
 }
 async function restore(phase:Phase){
  const known=await lookup(phase);if(!known)return [];
  if((await currentPaths(input.paths)).length)throw invalid();
  for(const p of known.paths)await regular(p,!await entry(input.base,p));
  await authorize();
  await git(['--literal-pathspecs','restore','--source='+known.tree,'--worktree','--',...known.paths]);
  const candidate=await snapshot(input.paths);
  if(!candidate||candidate.tree!==known.tree)throw invalid();
  return known.paths;
 }
 async function checkedCommitTree(commit:string){
  if(!isSha(commit)||await git(['show','-s','--format=%P',commit])!==input.base)throw invalid();
  const known=await lookup('implementation');
  if(!known)return false;
  if(await git(['rev-parse',commit+'^{tree}'])!==known.tree)throw invalid();
  return true;
 }
 async function checkedCommit(commit:string){
  if(await git(['branch','--show-current'])!==input.branch||await git(['rev-parse','HEAD'])!==commit||await git(['status','--porcelain=v1','--untracked-files=all']))throw invalid();
  return checkedCommitTree(commit);
 }
 async function isRecoverableCommit(commit:string){
  const recorded=await git(['for-each-ref','--format=%(objectname)',prefix+'/commit']);
  return recorded===commit&&await checkedCommitTree(commit);
 }
 async function markCommit(commit:string){
  if(!await checkedCommit(commit))return false;
  const old=await git(['for-each-ref','--format=%(objectname)',prefix+'/commit']);
  if(old&&old!==commit)throw invalid();
  await authorize();
  if(!old)await git(['update-ref',prefix+'/commit',commit,'0'.repeat(40)]);
  return true;
 }
 async function recoverCommit(){
  const commit=await git(['for-each-ref','--format=%(objectname)',prefix+'/commit']);
  if(!commit)return null;
  if(!await checkedCommit(commit))throw invalid();
  return commit;
 }
 return {save,saveInterrupted,has,restore,preserveRecognizedDirty,markCommit,recoverCommit,isRecoverableCommit};
}
