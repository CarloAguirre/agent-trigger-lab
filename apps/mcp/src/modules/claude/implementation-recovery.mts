import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {isSha,unifiedId,validPaths} from '@agent/contracts';
type Git=(args:string[])=>Promise<string>;
const invalid=()=>Error('Implementation checkpoint does not match authorized base or scope');
export function implementationCheckpointRef(projectId:string,base:string){
 if(!unifiedId(projectId)||!isSha(base))throw invalid();
 return 'refs/acc/implementation-recovery/'+projectId+'/'+base;
}
function regularPaths(tree:string,allowed:readonly string[]):string[]{
 if(!tree||!tree.endsWith('\0'))throw invalid();
 const paths:string[]=[];
 for(const line of tree.slice(0,-1).split('\0')){
  const m=/^100644 blob [a-f0-9]{40}\t([^\r\n]+)$/.exec(line);
  if(!m||!allowed.includes(m[1])||paths.includes(m[1]))throw invalid();paths.push(m[1]);
 }
 if(!validPaths(paths))throw invalid();return paths;
}
export async function restoreImplementationCheckpoint(git:Git,root:string,projectId:string,base:string,allowed:readonly string[],authorize:()=>Promise<void>):Promise<string[]>{
 const ref=implementationCheckpointRef(projectId,base),sha=await git(['for-each-ref','--format=%(objectname)',ref]);
 if(!sha)return [];
 if(!isSha(sha)||!validPaths([...allowed]))throw invalid();
 const parents=(await git(['rev-list','--parents','-n','1',sha])).split(' ');
 if(parents.length!==4||parents[0]!==sha||parents[1]!==base||!parents.every(isSha))throw invalid();
 const [, ,index,untracked]=parents;
 if(await git(['diff','--name-only','-z',base,index]))throw invalid();
 const diff=await git(['diff','--name-only','--no-renames','-z',base,sha]);
 if(diff&&!diff.endsWith('\0'))throw invalid();
 const tracked=diff?diff.slice(0,-1).split('\0'):[];
 if(tracked.some(p=>!allowed.includes(p))||tracked.length&&!validPaths(tracked))throw invalid();
 // Restore only regular changed blobs, never deletions, symlinks, or modes.
 if(tracked.length){
  const old=regularPaths(await git(['--literal-pathspecs','ls-tree','-r','-z',base,'--',...tracked]),tracked);
  const next=regularPaths(await git(['--literal-pathspecs','ls-tree','-r','-z',sha,'--',...tracked]),tracked);
  if(old.length!==tracked.length||next.length!==tracked.length)throw invalid();
 }
 const untrackedTree=await git(['ls-tree','-r','-z',untracked]);
 const added=untrackedTree?regularPaths(untrackedTree,allowed):[];
 const all=[...tracked,...added];if(!validPaths(all))throw invalid();
 for(const p of added)if(await git(['--literal-pathspecs','ls-tree','-r','-z',base,'--',p]))throw invalid();
 for(const p of all){
  let current=root;const parts=p.split('/');
  for(let i=0;i<parts.length;i++){
   current=join(current,parts[i]);let st;
   try{st=await lstat(current)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT'&&added.includes(p))break;throw invalid()}
   if(st.isSymbolicLink()||(i<parts.length-1?!st.isDirectory():!tracked.includes(p)||!st.isFile()))throw invalid();
  }
 }
 await authorize();
 if(await git(['rev-parse','HEAD'])!==base||await git(['status','--porcelain=v1','--untracked-files=all']))throw invalid();
 if(tracked.length)await git(['--literal-pathspecs','restore','--source='+sha,'--worktree','--',...tracked]);
 if(added.length)await git(['--literal-pathspecs','restore','--source='+untracked,'--worktree','--',...added]);
 return all;
}
