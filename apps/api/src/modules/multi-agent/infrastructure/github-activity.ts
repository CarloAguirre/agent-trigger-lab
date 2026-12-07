import {allLeasesLive} from '../domain/timing.js';
import {isDeepStrictEqual} from 'node:util';
import {isBranch,isRepository,isSha,validPaths,genericChanges,type MultiExecutionSnapshot,type MultiLease,type ScopedPlannedActivity} from '@agent/contracts';
import {activityBranch,integrationBranch} from '../domain/execution-state.js';
import {candidateBranch} from '../domain/candidate-branch.js';
import {selectCiRun,verifyCiJobs} from '../../orchestration/domain/general-verification.js';
import type {CommitObservation,PullRequestObservation} from '../domain/integration-policy.js';
import {runGithubCli} from '../../orchestration/infrastructure/runner-transport.js';

type Dict=Record<string,unknown>;
type Gh=(args:string[])=>Promise<unknown>;
export interface GithubActivityConfig {repository:string;baseBranch:string;baseSha:string;workflowId:number;workflowPath:string}
/** Callers must supply an exclusive, durable operation fence; no user/model-supplied
 * paths or credentials enter this adapter. Ambiguous mutations are never retried.
 */
export type OperationFence=()=>Promise<void>;
export interface PreparedCandidate {branch:string;sha:string;prNumber:number;integrationBase:string;activityHead:string}
export type PrPolicyReader=(pr:PullRequestObservation)=>Promise<PullRequestObservation['policy']>;
function requireEvidence(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message)}
function object(v:unknown):Dict{requireEvidence(v&&typeof v==='object'&&!Array.isArray(v),'Invalid GitHub response');return v as Dict}
function refSha(v:unknown,expected:string){
 const r=object(v),o=object(r.object);
 requireEvidence(r.ref==='refs/heads/'+expected&&o.type==='commit'&&isSha(o.sha),'Unexpected Git ref');
 return o.sha;
}
export function createGithubActivityAdapter(config:GithubActivityConfig,gh:Gh=runGithubCli,now=Date.now){
 const c=structuredClone(config);
 requireEvidence(isRepository(c.repository)&&isBranch(c.baseBranch)&&isSha(c.baseSha)&&Number.isSafeInteger(c.workflowId)&&c.workflowId>0&&/^\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml$/.test(c.workflowPath)&&!c.baseBranch.startsWith('experiment/'),'Invalid repository configuration');
 const request=(path:string)=>gh(['api','repos/'+c.repository+'/'+path]);
 const ref=async(branch:string)=>refSha(await request('git/ref/heads/'+encodeURIComponent(branch)),branch);
 async function verifyBase(){
  const [sha,raw]=await Promise.all([ref(c.baseBranch),request('actions/workflows/'+c.workflowId)]);
  const w=object(raw);requireEvidence(sha===c.baseSha&&w.id===c.workflowId&&w.path===c.workflowPath&&w.state==='active','Base or CI changed');
 }
 async function createRef(branch:string,sha:string,fence:OperationFence){
  requireEvidence(branch!==c.baseBranch&&branch!=='main'&&isSha(sha),'Protected ref');
  await fence();
  const r=await gh(['api','repos/'+c.repository+'/git/refs','--method','POST','-f','ref=refs/heads/'+branch,'-f','sha='+sha]);
  requireEvidence(refSha(r,branch)===sha,'Branch creation not confirmed; reconcile');
  await fence();requireEvidence(await ref(branch)===sha,'Branch changed; reconcile');
  await verifyBase();await fence();return {branch,sha};
 }
 function validateLease(s:MultiExecutionSnapshot,l:MultiLease,phase:string){
  requireEvidence(s.phase==='RUNNING'&&allLeasesLive(s,now())&&s.leases.some(x=>isDeepStrictEqual(x,l))&&s.records.some(r=>r.activityId===l.activityId&&r.agentId===l.agentId&&r.attempt===l.attempt&&r.phase===phase)&&l.branch===activityBranch(s.projectId,l.activityId,l.attempt),'Lease not authorized');
 }
 async function createIntegration(s:MultiExecutionSnapshot,fence:OperationFence){
  requireEvidence(s.phase==='RUNNING'&&(s.version===0||s.version===1&&s.remoteJournal.length===1&&s.remoteJournal[0].state==='INTENT'&&s.remoteJournal[0].operation.kind==='INTEGRATION_REF')&&s.integrationSha===c.baseSha&&!s.leases.length,'Initial execution required');
  await verifyBase();return createRef(integrationBranch(s.projectId),c.baseSha,fence);
 }
 async function createActivity(s:MultiExecutionSnapshot,l:MultiLease,fence:OperationFence){
  validateLease(s,l,'RESERVED');
  await verifyBase();
  requireEvidence(l.baseSha===s.integrationSha&&await ref(integrationBranch(s.projectId))===l.baseSha,'Integration base changed; reconcile');
  return createRef(l.branch,l.baseSha,fence);
 }
 async function openPullRequest(s:MultiExecutionSnapshot,l:MultiLease,task:ScopedPlannedActivity,fence:OperationFence,expectedHead?:string){
  validateLease(s,l,'DEVELOPING');
  requireEvidence(task.id===l.activityId&&task.mode==='AGENT'&&!task.blockers.length&&validPaths(task.paths),'Activity scope not authorized');
  await verifyBase();
  const base=integrationBranch(s.projectId);
  const [baseSha,head]=await Promise.all([ref(base),ref(l.branch)]);
  requireEvidence(baseSha===s.integrationSha&&head!==l.baseSha&&(!expectedHead||head===expectedHead),'Branch not ready or base changed');
  const commit=object(await request('commits/'+head+'?per_page=100'));
  requireEvidence(commit.sha===head&&Array.isArray(commit.parents)&&commit.parents.length===1&&object(commit.parents[0]).sha===l.baseSha&&Array.isArray(commit.files)&&commit.files.length<100&&genericChanges(task.paths,commit.files),'Activity commit not scoped');
  await fence();
  const [checkedBase,checkedHead]=await Promise.all([ref(base),ref(l.branch)]);
  requireEvidence(checkedBase===baseSha&&checkedHead===head,'PR refs changed');
  await fence();
  const raw=object(await gh(['api','repos/'+c.repository+'/pulls','--method','POST','-f','title=ACC activity '+l.branch.split('/')[1]+' '+l.attempt,'-f','head='+l.branch,'-f','base='+base,'-F','draft=false']));
  function verifyPr(p:Dict){
   const h=object(p.head),b=object(p.base);
   requireEvidence(Number.isSafeInteger(p.number)&&Number(p.number)>0&&p.state==='open'&&p.draft===false&&h.ref===l.branch&&h.sha===head&&object(h.repo).full_name===c.repository&&b.ref===base&&b.sha===baseSha&&object(b.repo).full_name===c.repository,'PR creation not confirmed; reconcile');
   return Number(p.number);
  }
  const number=verifyPr(raw);
  await fence();requireEvidence(verifyPr(object(await request('pulls/'+number)))===number,'PR changed; reconcile');
  await verifyBase();await fence();
  return {number,headSha:head,baseSha,headBranch:l.branch,baseBranch:base};
 }

 async function readPr(s:MultiExecutionSnapshot,l:MultiLease,number:number){
  requireEvidence(Number.isSafeInteger(number)&&number>0,'Invalid PR number');
  const p=object(await request('pulls/'+number)),h=object(p.head),b=object(p.base);
  requireEvidence(p.number===number&&p.state==='open'&&p.draft===false&&h.ref===l.branch&&isSha(h.sha)&&object(h.repo).full_name===c.repository&&b.ref===integrationBranch(s.projectId)&&b.sha===s.integrationSha&&object(b.repo).full_name===c.repository,'PR changed; reconcile');
  return {number,repository:c.repository,state:'open',draft:false,headBranch:l.branch,headSha:h.sha,baseBranch:integrationBranch(s.projectId),baseSha:s.integrationSha,policy:'UNKNOWN'} satisfies PullRequestObservation;
 }
 async function readActivity(l:MultiLease,task:ScopedPlannedActivity,head:string){
  const a=object(await request('commits/'+head+'?per_page=100'));
  requireEvidence(task.id===l.activityId&&task.mode==='AGENT'&&!task.blockers.length&&validPaths(task.paths)&&a.sha===head&&head!==l.baseSha&&Array.isArray(a.parents)&&a.parents.length===1&&object(a.parents[0]).sha===l.baseSha&&Array.isArray(a.files)&&a.files.length<100&&genericChanges(task.paths,a.files),'Invalid activity commit or scope');
  return {raw:a,observation:{sha:head,parents:[l.baseSha],files:a.files,filesComplete:true} satisfies CommitObservation};
 }
 async function readCandidate(s:MultiExecutionSnapshot,l:MultiLease,task:ScopedPlannedActivity,p:PreparedCandidate){
  requireEvidence(p.integrationBase===s.integrationSha&&p.branch===candidateBranch(s.projectId,l,p.integrationBase,p.activityHead)&&isSha(p.sha)&&p.sha!==p.integrationBase&&p.sha!==p.activityHead,'Stale candidate identity');
  requireEvidence(await ref(p.branch)===p.sha,'Candidate ref changed');
  const a=object(await request('commits/'+p.sha+'?per_page=100'));
  requireEvidence(a.sha===p.sha&&Array.isArray(a.parents)&&a.parents.length===2&&object(a.parents[0]).sha===p.integrationBase&&object(a.parents[1]).sha===p.activityHead,'Candidate parents changed');
  // GitHub commit-file projections for merges are not used as a first-parent diff.
  const diff=object(await request('compare/'+p.integrationBase+'...'+p.sha+'?per_page=100'));
  requireEvidence(object(diff.base_commit).sha===p.integrationBase&&object(diff.merge_base_commit).sha===p.integrationBase&&diff.status==='ahead'&&Array.isArray(diff.files)&&diff.files.length<100&&genericChanges(task.paths,diff.files),'Combined candidate changes outside scope');
  return {sha:p.sha,parents:[p.integrationBase,p.activityHead],files:diff.files,filesComplete:true} satisfies CommitObservation;
 }
 async function prepareCandidate(s:MultiExecutionSnapshot,l:MultiLease,task:ScopedPlannedActivity,prNumber:number,fence:OperationFence,expectedHead?:string):Promise<PreparedCandidate>{
  validateLease(s,l,'INTEGRATING');await verifyBase();
  requireEvidence(await ref(integrationBranch(s.projectId))===s.integrationSha,'Integration base changed');
  const pr=await readPr(s,l,prNumber);
  requireEvidence(await ref(l.branch)===pr.headSha&&(!expectedHead||pr.headSha===expectedHead),'Activity ref changed');
  const activity=await readActivity(l,task,pr.headSha),branch=candidateBranch(s.projectId,l,s.integrationSha,pr.headSha);
  let sha:string;
  // If the activity is based on current integration, its tree is the exact
  // combined tree. Create a two-parent commit without fast-forward ambiguity.
  if(l.baseSha===s.integrationSha){
   const tree=object(object(activity.raw.commit).tree).sha;
   requireEvidence(isSha(tree),'Activity tree missing');
   await fence();
   const commit=object(await gh(['api','repos/'+c.repository+'/git/commits','--method','POST','-f','message=ACC verified integration candidate','-f','tree='+tree,'-f','parents[]='+s.integrationSha,'-f','parents[]='+pr.headSha]));
   requireEvidence(isSha(commit.sha),'Candidate commit not confirmed');sha=commit.sha;
   await createRef(branch,sha,fence);
  }else{
   // Merge on a disposable candidate branch only, never on integration/main.
   await createRef(branch,s.integrationSha,fence);
   await fence();
   const merged=object(await gh(['api','repos/'+c.repository+'/merges','--method','POST','-f','base='+branch,'-f','head='+pr.headSha,'-f','commit_message=ACC combined integration candidate']));
   requireEvidence(isSha(merged.sha),'Candidate merge not confirmed');sha=merged.sha;
  }
  const p={branch,sha,prNumber,integrationBase:s.integrationSha,activityHead:pr.headSha};
  await fence();await readCandidate(s,l,task,p);await verifyBase();
  requireEvidence(await ref(integrationBranch(s.projectId))===s.integrationSha&&await ref(l.branch)===pr.headSha,'Refs changed during candidate build');
  await fence();return p;
 }
 async function observeCandidate(s:MultiExecutionSnapshot,l:MultiLease,task:ScopedPlannedActivity,p:PreparedCandidate,readPolicy:PrPolicyReader){
  validateLease(s,l,'INTEGRATING');await verifyBase();
  const integrationHead=await ref(integrationBranch(s.projectId)),activityBranchHead=await ref(l.branch);
  requireEvidence(integrationHead===s.integrationSha&&activityBranchHead===p.activityHead,'Candidate refs changed');
  const pr=await readPr(s,l,p.prNumber);requireEvidence(pr.headSha===p.activityHead,'PR head changed');
  const activityCommit=(await readActivity(l,task,pr.headSha)).observation;
  const candidate=await readCandidate(s,l,task,p);
  const runs=await request('actions/workflows/'+c.workflowId+'/runs?branch='+encodeURIComponent(p.branch)+'&event=push&head_sha='+p.sha+'&per_page=100');
  const run=selectCiRun({branch:p.branch,workflowId:c.workflowId},p.sha,runs);
  if(!run||run.status!=='completed')return {phase:'WAITING_CI'} as const;
  requireEvidence(/^[0-9]+$/.test(String(run.id))&&run.conclusion==='success','Candidate CI failed');
  await verifyCiJobs(p.sha,await request('actions/runs/'+String(run.id)+'/jobs?per_page=100'));
  const policy=await readPolicy(pr);
  requireEvidence(['ALLOWED','REVIEW_REQUIRED','BLOCKED','UNKNOWN'].includes(policy),'Invalid PR policy observation');
  return {phase:'CI_VERIFIED',observation:{repository:c.repository,workflowId:c.workflowId,integrationHead,activityBranchHead,pr:{...pr,policy},activityCommit,candidate,ci:{id:String(run.id),repository:c.repository,workflowId:c.workflowId,headSha:p.sha,status:'completed',conclusion:'success'}}} as const;
 }
 async function activityReady(s:MultiExecutionSnapshot,l:MultiLease,task:ScopedPlannedActivity){
  validateLease(s,l,'DEVELOPING');await verifyBase();
  requireEvidence(await ref(integrationBranch(s.projectId))===s.integrationSha,'Integration base changed');
  const head=await ref(l.branch);
  if(head===l.baseSha)return null;
  await readActivity(l,task,head);return head;
 }
 return {createIntegration,createActivity,activityReady,openPullRequest,prepareCandidate,observeCandidate};
}
