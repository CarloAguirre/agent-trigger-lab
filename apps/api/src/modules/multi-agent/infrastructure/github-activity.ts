import {isDeepStrictEqual} from 'node:util';
import {isBranch,isRepository,isSha,validPaths,genericChanges,type MultiExecutionSnapshot,type MultiLease,type ScopedPlannedActivity} from '@agent/contracts';
import {activityBranch,integrationBranch} from '../domain/execution-state.js';
import {runGithubCli} from '../../orchestration/infrastructure/runner-transport.js';

type Dict=Record<string,unknown>;
type Gh=(args:string[])=>Promise<unknown>;
export interface GithubActivityConfig {repository:string;baseBranch:string;baseSha:string;workflowId:number;workflowPath:string}
/** Callers must supply an exclusive, durable operation fence; no user/model-supplied
 * paths or credentials enter this adapter. Ambiguous mutations are never retried.
 */
export type OperationFence=()=>Promise<void>;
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
  requireEvidence(s.phase==='RUNNING'&&s.leases.every(x=>x.expiresAt>now())&&s.leases.some(x=>isDeepStrictEqual(x,l))&&s.records.some(r=>r.activityId===l.activityId&&r.agentId===l.agentId&&r.attempt===l.attempt&&r.phase===phase)&&l.branch===activityBranch(s.projectId,l.activityId,l.attempt),'Lease not authorized');
 }
 async function createIntegration(s:MultiExecutionSnapshot,fence:OperationFence){
  requireEvidence(s.phase==='RUNNING'&&s.version===0&&s.integrationSha===c.baseSha&&!s.leases.length,'Initial execution required');
  await verifyBase();return createRef(integrationBranch(s.projectId),c.baseSha,fence);
 }
 async function createActivity(s:MultiExecutionSnapshot,l:MultiLease,fence:OperationFence){
  validateLease(s,l,'RESERVED');
  await verifyBase();
  requireEvidence(l.baseSha===s.integrationSha&&await ref(integrationBranch(s.projectId))===l.baseSha,'Integration base changed; reconcile');
  return createRef(l.branch,l.baseSha,fence);
 }
 async function openPullRequest(s:MultiExecutionSnapshot,l:MultiLease,task:ScopedPlannedActivity,fence:OperationFence){
  validateLease(s,l,'DEVELOPING');
  requireEvidence(task.id===l.activityId&&task.mode==='AGENT'&&!task.blockers.length&&validPaths(task.paths),'Activity scope not authorized');
  await verifyBase();
  const base=integrationBranch(s.projectId);
  const [baseSha,head]=await Promise.all([ref(base),ref(l.branch)]);
  requireEvidence(baseSha===s.integrationSha&&head!==l.baseSha,'Branch not ready or base changed');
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
 return {createIntegration,createActivity,openPullRequest};
}
