import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {isSha,unifiedId,validPaths} from '@agent/contracts';
type Git=(args:string[])=>Promise<string>;
const invalid=()=>Error('TDD checkpoint does not match authorized base or test scope');
export const testPath=(p:string)=>/(?:^|\/)(?:tests?|__tests__)(?:\/|$)|\.(?:spec|test)\.[cm]?[jt]sx?$/.test(p);
export function tddCheckpointRef(projectId:string,base:string){
 if(!unifiedId(projectId)||!isSha(base))throw invalid();
 return 'refs/acc/tdd-recovery/'+projectId+'/'+base;
}
export function checkpointFiles(tree:string,allowed:readonly string[]){
 if(!tree||!tree.endsWith('\0'))throw invalid();
 const paths:string[]=[];
 for(const line of tree.slice(0,-1).split('\0')){
  const m=/^100644 blob [a-f0-9]{40}\t([^\r\n]+)$/.exec(line);
  if(!m||!allowed.includes(m[1])||!testPath(m[1])||paths.includes(m[1]))throw invalid();
  paths.push(m[1]);
 }
 if(!validPaths(paths))throw invalid();
 return paths;
}
// Opt-in only: the operator creates a local ref pointing to the explicitly
// backed-up stash. Never enumerate or apply arbitrary stashes. Only untracked
// regular test files are accepted; tracked edits and staged work are rejected.
// The original stash and the ref remain intact even if validation fails.
export async function restoreTddCheckpoint(git:Git,root:string,projectId:string,base:string,allowed:readonly string[],authorize:()=>Promise<void>):Promise<string[]>{
 const ref=tddCheckpointRef(projectId,base),sha=await git(['for-each-ref','--format=%(objectname)',ref]);
 if(!sha)return [];
 if(!isSha(sha)||!validPaths([...allowed]))throw invalid();
 const parents=(await git(['rev-list','--parents','-n','1',sha])).split(' ');
 if(parents.length!==4||parents[0]!==sha||parents[1]!==base||!parents.every(isSha))throw invalid();
 const [, ,index,untracked]=parents;
 if(await git(['diff','--name-only','-z',base,sha])||await git(['diff','--name-only','-z',base,index]))throw invalid();
 const paths=checkpointFiles(await git(['ls-tree','-r','-z',untracked]),allowed);
 for(const path of paths){
  let current=root;const parts=path.split('/');
  for(let i=0;i<parts.length;i++){
   current=join(current,parts[i]);let st;
   try{st=await lstat(current)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')break;throw e}
   if(st.isSymbolicLink()||i===parts.length-1||!st.isDirectory())throw invalid();
  }
 }
 await authorize();
 if(await git(['rev-parse','HEAD'])!==base||await git(['status','--porcelain=v1','--untracked-files=all']))throw invalid();
 // All restored paths were checked against the exact activity and source tree.
 // Literal pathspecs avoid interpreting Git glob syntax.
 await git(['--literal-pathspecs','restore','--source='+untracked,'--worktree','--',...paths]);
 return paths;
}
