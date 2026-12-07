import {allLeasesLive} from '../domain/timing.js';
import {isDeepStrictEqual} from 'node:util';
import {isRepository,isBranch,isSha,genericChanges,validPaths,type MultiExecutionSnapshot,type MultiLease,type MultiRemoteIntent,type ScopedPlannedActivity} from '@agent/contracts';
import {activityBranch,integrationBranch} from '../domain/execution-state.js';
import {candidateBranch} from '../domain/candidate-branch.js';
import {remoteKey,pendingRemoteOperations} from '../domain/remote-journal.js';
import type {NativeMergeObservation} from '../domain/native-merge-policy.js';
import type {GithubActivityConfig,OperationFence,PreparedCandidate,PrPolicyReader} from './github-activity.js';
import type {PullRequestObservation} from '../domain/integration-policy.js';
import {runGithubCli} from '../../orchestration/infrastructure/runner-transport.js';
import {selectCiRun,verifyCiJobs} from '../../orchestration/domain/general-verification.js';
type Dict=Record<string,unknown>;
function check(v:unknown,m:string):asserts v{if(!v)throw Error(m)}
function obj(v:unknown):Dict{check(v&&typeof v==='object'&&!Array.isArray(v),'Invalid GitHub response');return v as Dict}
export function createGithubNativeMergeAdapter(config:GithubActivityConfig,readPolicy:PrPolicyReader,gh:(args:string[])=>Promise<unknown>=runGithubCli,now=Date.now){
 const c=structuredClone(config);
 check(isRepository(c.repository)&&isBranch(c.baseBranch)&&!c.baseBranch.startsWith('experiment/')&&isSha(c.baseSha)&&Number.isSafeInteger(c.workflowId)&&c.workflowId>0&&/^\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml$/.test(c.workflowPath),'Invalid native merge configuration');
 const get=(p:string)=>gh(['api','repos/'+c.repository+'/'+p]);
 async function ref(branch:string){
  const r=obj(await get('git/ref/heads/'+encodeURIComponent(branch))),o=obj(r.object);
  check(r.ref==='refs/heads/'+branch&&o.type==='commit'&&isSha(o.sha),'Invalid Git ref');return o.sha;
 }
 async function base(){
  const w=obj(await get('actions/workflows/'+c.workflowId));
  check(await ref(c.baseBranch)===c.baseSha&&w.id===c.workflowId&&w.path===c.workflowPath&&w.state==='active','Base or CI changed');
 }
 function lease(s:MultiExecutionSnapshot,l:MultiLease,t:ScopedPlannedActivity){
  check(s.phase==='RUNNING'&&allLeasesLive(s,now())&&s.leases.some(x=>isDeepStrictEqual(x,l))&&s.records.some(r=>r.activityId===l.activityId&&r.phase==='INTEGRATING'&&r.agentId===l.agentId)&&l.branch===activityBranch(s.projectId,l.activityId,l.attempt)&&t.id===l.activityId&&t.mode==='AGENT'&&!t.blockers.length&&validPaths(t.paths),'Native merge scope unavailable');
 }
 async function commit(sha:string,first:string,second:string){
  const r=obj(await get('commits/'+sha+'?per_page=100')),tree=obj(obj(r.commit).tree).sha;
  check(r.sha===sha&&isSha(tree)&&Array.isArray(r.parents)&&r.parents.length===2&&obj(r.parents[0]).sha===first&&obj(r.parents[1]).sha===second,'Merge parents or tree changed');return tree;
 }
 async function diff(t:ScopedPlannedActivity,first:string,sha:string){
  const d=obj(await get('compare/'+first+'...'+sha+'?per_page=100'));
  check(obj(d.base_commit).sha===first&&obj(d.merge_base_commit).sha===first&&d.status==='ahead'&&Array.isArray(d.files)&&d.files.length<100&&genericChanges(t.paths,d.files),'Merged diff outside scope');return d.files;
 }
 async function pr(s:MultiExecutionSnapshot,l:MultiLease,n:number,head:string){
  check(Number.isSafeInteger(n)&&n>0,'Invalid PR number');
  const p=obj(await get('pulls/'+n)),h=obj(p.head),b=obj(p.base);
  check(p.number===n&&h.ref===l.branch&&h.sha===head&&obj(h.repo).full_name===c.repository&&b.ref===integrationBranch(s.projectId)&&obj(b.repo).full_name===c.repository&&p.draft===false,'PR identity changed');
  return {p,b};
 }
 async function prepareTree(s:MultiExecutionSnapshot,l:MultiLease,t:ScopedPlannedActivity,p:PreparedCandidate){
  lease(s,l,t);await base();
  check(p.integrationBase===s.integrationSha&&p.branch===candidateBranch(s.projectId,l,p.integrationBase,p.activityHead)&&await ref(p.branch)===p.sha&&await ref(integrationBranch(s.projectId))===p.integrationBase&&await ref(l.branch)===p.activityHead,'Candidate refs changed');
  const tree=await commit(p.sha,p.integrationBase,p.activityHead);await diff(t,p.integrationBase,p.sha);
  return tree;
 }
 function intent(s:MultiExecutionSnapshot,l:MultiLease,o:MultiRemoteIntent){
  check(o.kind==='NATIVE_MERGE'&&o.key===remoteKey('NATIVE_MERGE',l.leaseId)&&o.leaseId===l.leaseId&&o.activityId===l.activityId&&o.baseSha===s.integrationSha&&isSha(o.headSha)&&isSha(o.candidateSha)&&isSha(o.candidateTreeSha)&&o.branch===candidateBranch(s.projectId,l,o.baseSha,o.headSha)&&Number.isSafeInteger(o.prNumber)&&Number(o.prNumber)>0,'Invalid merge intent');
 }
 async function merged(s:MultiExecutionSnapshot,l:MultiLease,t:ScopedPlannedActivity,o:MultiRemoteIntent,sha:string){
  lease(s,l,t);intent(s,l,o);await base();
  check(isSha(sha)&&sha!==o.baseSha&&sha!==o.headSha&&await ref(integrationBranch(s.projectId))===sha,'Merged integration ref changed');
  const {p}=await pr(s,l,o.prNumber!,o.headSha!);
  check(p.state==='closed'&&p.merged===true&&p.merge_commit_sha===sha,'Native PR merge not confirmed');
  const treeSha=await commit(sha,o.baseSha,o.headSha!);
  check(treeSha===o.candidateTreeSha,'Merged tree differs from approved candidate');
  const files=await diff(t,o.baseSha,sha);
  check(await ref(integrationBranch(s.projectId))===sha,'Merged integration ref changed');
  return {sha,treeSha,parents:[o.baseSha,o.headSha!],files,filesComplete:true,prNumber:o.prNumber!,prMerged:true,integrationHead:sha,repository:c.repository};
 }
 async function merge(s:MultiExecutionSnapshot,l:MultiLease,t:ScopedPlannedActivity,o:MultiRemoteIntent,fence:OperationFence){
  lease(s,l,t);intent(s,l,o);
  check(pendingRemoteOperations(s).some(e=>isDeepStrictEqual(e.operation,o)),'Merge not durably authorized');
  const p:PreparedCandidate={branch:o.branch,sha:o.candidateSha!,prNumber:o.prNumber!,integrationBase:o.baseSha,activityHead:o.headSha!};
  check(await prepareTree(s,l,t,p)===o.candidateTreeSha,'Candidate tree changed');
  const observed=await pr(s,l,p.prNumber,p.activityHead);
  check(observed.p.state==='open'&&observed.p.merged===false&&observed.b.sha===o.baseSha,'PR not ready');
  const policy:PullRequestObservation={number:p.prNumber,repository:c.repository,state:'open',draft:false,headBranch:l.branch,headSha:p.activityHead,baseBranch:integrationBranch(s.projectId),baseSha:o.baseSha,policy:'UNKNOWN'};
  check(await readPolicy(policy)==='ALLOWED','PR policy no longer allows merge');
  check(await ref(integrationBranch(s.projectId))===o.baseSha&&await ref(l.branch)===p.activityHead,'PR refs changed');
  await fence();
  // Native PR operation with head guard, never direct ref update or admin bypass.
  // The API does not atomically guard the base. Postcondition verification
  // quarantines a raced or different tree rather than treating it as integrated.
  const result=obj(await gh(['api','repos/'+c.repository+'/pulls/'+p.prNumber+'/merge','--method','PUT','-f','sha='+p.activityHead,'-f','merge_method=merge','-f','commit_title=ACC verified activity integration']));
  check(result.merged===true&&isSha(result.sha),'Native merge not confirmed');
  await fence();await merged(s,l,t,o,result.sha);await fence();return result.sha;
 }
 async function observe(s:MultiExecutionSnapshot,l:MultiLease,t:ScopedPlannedActivity,o:MultiRemoteIntent,sha:string){
  const observed=await merged(s,l,t,o,sha),branch=integrationBranch(s.projectId);
  const runs=await get('actions/workflows/'+c.workflowId+'/runs?branch='+encodeURIComponent(branch)+'&event=push&head_sha='+sha+'&per_page=100');
  const run=selectCiRun({branch,workflowId:c.workflowId},sha,runs);
  if(!run||run.status!=='completed')return {phase:'WAITING_CI'} as const;
  check(/^[0-9]+$/.test(String(run.id))&&String(run.id)!==o.ciRunId&&run.conclusion==='success','Merged CI failed or stale');
  verifyCiJobs(sha,await get('actions/runs/'+String(run.id)+'/jobs?per_page=100'));
  check(await ref(branch)===sha,'Merged integration ref changed');
  const observation:NativeMergeObservation={...observed,ci:{id:String(run.id),workflowId:c.workflowId,headSha:sha,status:'completed',conclusion:'success'}};
  return {phase:'CI_VERIFIED',observation} as const;
 }
 return {prepareTree,merge,observe};
}
