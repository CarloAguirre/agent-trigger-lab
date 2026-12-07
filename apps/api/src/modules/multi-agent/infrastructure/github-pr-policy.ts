import {isRepository,isSha} from '@agent/contracts';
import type {PrPolicyReader} from './github-activity.js';
import {runGithubCli} from '../../orchestration/infrastructure/runner-transport.js';
type Dict=Record<string,unknown>;
const object=(v:unknown):Dict=>v&&typeof v==='object'&&!Array.isArray(v)?v as Dict:{};
const query='query AccPullRequestPolicy($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){nameWithOwner pullRequest(number:$number){number state isDraft headRefName headRefOid baseRefName baseRefOid headRepository{nameWithOwner} baseRepository{nameWithOwner} mergeable mergeStateStatus reviewDecision}}}';
/** Read-only GraphQL query. CLEAN is an observation, not permission to push
 * directly or bypass server branch protection. Native merge must recheck policy.
 */
export function createGithubPrPolicyReader(repository:string,gh:(args:string[])=>Promise<unknown>=runGithubCli):PrPolicyReader{
 if(!isRepository(repository))throw Error('Invalid repository');
 const [owner,name]=repository.split('/');
 return async pr=>{
  if(pr.repository!==repository||!Number.isSafeInteger(pr.number)||pr.number<1||!isSha(pr.headSha)||!isSha(pr.baseSha))return 'BLOCKED';
  try{
   const response=object(await gh(['api','graphql','-f','query='+query,'-f','owner='+owner,'-f','name='+name,'-F','number='+pr.number]));
   if(response.errors!==undefined)return 'UNKNOWN';
   const r=object(object(response.data).repository),p=object(r.pullRequest);
   if(r.nameWithOwner!==repository||p.number!==pr.number||p.state!=='OPEN'||p.isDraft!==false||p.headRefName!==pr.headBranch||p.headRefOid!==pr.headSha||p.baseRefName!==pr.baseBranch||p.baseRefOid!==pr.baseSha||object(p.headRepository).nameWithOwner!==repository||object(p.baseRepository).nameWithOwner!==repository)return 'BLOCKED';
   if(p.reviewDecision==='CHANGES_REQUESTED'||p.reviewDecision==='REVIEW_REQUIRED')return 'REVIEW_REQUIRED';
   if(p.mergeable==='CONFLICTING'||['DIRTY','DRAFT'].includes(String(p.mergeStateStatus)))return 'BLOCKED';
   if(p.mergeable!=='MERGEABLE'||p.mergeStateStatus!=='CLEAN'||!(p.reviewDecision==='APPROVED'||p.reviewDecision===null))return 'UNKNOWN';
   return 'ALLOWED';
  }catch{return 'UNKNOWN'}
 };
}
