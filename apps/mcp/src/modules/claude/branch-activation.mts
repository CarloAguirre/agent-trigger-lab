import {isSha} from '@agent/contracts';
type Git=(args:string[])=>Promise<string>;
type Binding={projectId:string;branch:string;base:string};
// The caller has verified both origin URLs and holds the exact activity grant.
// Verify remote before switching. Never advance, reset or overwrite a local
// branch; an unpushed local commit is eligible only with its exact checkpoint.
export async function activateAuthorizedBranch(git:Git,input:Binding,authorize:()=>Promise<void>,recoverable:(commit:string)=>Promise<boolean>){
 if(input.branch!=='experiment/project-'+input.projectId||!/^experiment\/project-[a-f0-9-]{36}$/.test(input.branch)||!isSha(input.base))throw Error('Invalid repository binding');
 await authorize();
 const current=await git(['branch','--show-current']);
 if(current===input.branch)return false;
 if(await git(['status','--porcelain=v1','--untracked-files=all']))throw Error('Local workspace contains uncommitted changes; preserve them before Play');
 if(!current&&await git(['rev-parse','HEAD'])!==input.base)throw Error('Local HEAD does not match authorized SHA; synchronize before Play');
 await git(['fetch','--no-tags','--no-recurse-submodules','origin','refs/heads/'+input.branch]);
 if(await git(['rev-parse','--verify','FETCH_HEAD'])!==input.base)throw Error('Authorized SHA changed');
 const local=await git(['for-each-ref','--format=%(objectname)','refs/heads/'+input.branch]);
 if(local&&(!isSha(local)||local!==input.base&&!await recoverable(local)))throw Error('Local integration branch has diverged; preserve local commits');
 await authorize();
 if(await git(['branch','--show-current'])!==current||await git(['status','--porcelain=v1','--untracked-files=all']))throw Error('Local workspace contains uncommitted changes; preserve them before Play');
 if(local)await git(['switch','--no-guess','--no-overwrite-ignore',input.branch]);
 else await git(['switch','--no-overwrite-ignore','-c',input.branch,input.base]);
 if(await git(['branch','--show-current'])!==input.branch||await git(['rev-parse','HEAD'])!==(local||input.base)||await git(['status','--porcelain=v1','--untracked-files=all']))throw Error('Workspace not clean');
 return true;
}
