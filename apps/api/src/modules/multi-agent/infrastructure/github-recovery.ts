import {isRepository,isSha,type MultiExecutionSnapshot,type MultiRemoteIntent} from '@agent/contracts';
import {integrationBranch} from '../domain/execution-state.js';
import {validateRemoteJournal} from '../domain/remote-journal.js';
import {runGithubCli} from '../../orchestration/infrastructure/runner-transport.js';
import type {ReadRemoteOperation,RecoveryObservation} from '../services/recovery.js';
type Dict=Record<string,unknown>;
const obj=(v:unknown):Dict=>v&&typeof v==='object'&&!Array.isArray(v)?v as Dict:{};
export function createGithubRecoveryReader(repository:string,gh:(args:string[])=>Promise<unknown>=runGithubCli):ReadRemoteOperation{
 if(!isRepository(repository))throw Error('Invalid repository');
 const get=(path:string)=>gh(['api','repos/'+repository+'/'+path]);
 async function ref(branch:string){
  const r=obj(await get('git/ref/heads/'+encodeURIComponent(branch))),o=obj(r.object);
  if(r.ref!=='refs/heads/'+branch||o.type!=='commit'||!isSha(o.sha))throw Error('Unexpected remote ref');
  return o.sha;
 }
 function sameRepo(v:unknown){return obj(v).full_name===repository}
 function prMatches(p:Dict,s:MultiExecutionSnapshot,o:MultiRemoteIntent,headBranch:string){
  const h=obj(p.head),b=obj(p.base);
  return h.ref===headBranch&&h.sha===o.headSha&&sameRepo(h.repo)&&b.ref===integrationBranch(s.projectId)&&sameRepo(b.repo);
 }
 return async(s,o):Promise<RecoveryObservation>=>{
  validateRemoteJournal(s);
  if(!s.remoteJournal.some(e=>e.state==='INTENT'&&e.operation.key===o.key&&JSON.stringify(e.operation)===JSON.stringify(o)))throw Error('Unknown operation');
  const result=(finding:RecoveryObservation['finding'],observedSha?:string,prNumber?:number):RecoveryObservation=>({key:o.key,finding,...(observedSha?{observedSha}:{}),...(prNumber?{prNumber}:{})});
  if(o.kind==='INTEGRATION_REF'||o.kind==='ACTIVITY_REF'){
   const head=await ref(o.branch);return result(head===o.baseSha?'MATCH':'MISMATCH',head);
  }
  if(o.kind==='PR_OPEN'){
   const owner=repository.split('/')[0],raw=await get('pulls?state=all&head='+encodeURIComponent(owner+':'+o.branch)+'&base='+encodeURIComponent(integrationBranch(s.projectId))+'&per_page=100');
   if(!Array.isArray(raw)||raw.length!==1)return result(raw&&Array.isArray(raw)&&raw.length>1?'MISMATCH':'UNKNOWN');
   const p=obj(raw[0]),n=p.number,h=obj(p.head),b=obj(p.base);
   return prMatches(p,s,o,o.branch)&&p.state==='open'&&p.draft===false&&b.sha===o.baseSha&&Number.isSafeInteger(n)&&Number(n)>0?result('MATCH',String(h.sha),Number(n)):result('MISMATCH');
  }
  if(o.kind==='CANDIDATE'){
   const head=await ref(o.branch);
   if(head===o.baseSha)return result('PARTIAL',head);
   const c=obj(await get('commits/'+head+'?per_page=100')),parents=Array.isArray(c.parents)?c.parents.map(p=>obj(p).sha):[];
   // Match identifies the remote candidate, not proof of CI/CD or scope.
   return result(c.sha===head&&parents.length===2&&parents[0]===o.baseSha&&parents[1]===o.headSha?'MATCH':'MISMATCH',head);
  }
  const head=await ref(integrationBranch(s.projectId)),p=obj(await get('pulls/'+o.prNumber));
  const branch=s.leases.find(l=>l.leaseId===o.leaseId)?.branch;
  if(!branch||p.number!==o.prNumber||!prMatches(p,s,o,branch))return result('MISMATCH',head);
  if(head===o.baseSha&&p.state==='open'&&p.merged===false)return result('PARTIAL',head,o.prNumber);
  if(o.kind==='NATIVE_MERGE'){
   if(p.state!=='closed'||p.merged!==true||p.merge_commit_sha!==head)return result('MISMATCH',head,o.prNumber);
   const c=obj(await get('commits/'+head+'?per_page=100')),parents=Array.isArray(c.parents)?c.parents.map(v=>obj(v).sha):[];
   const confirmed=s.remoteJournal.find(e=>e.state==='CONFIRMED'&&e.key===o.key);
   return result(c.sha===head&&parents.length===2&&parents[0]===o.baseSha&&parents[1]===o.headSha&&obj(obj(c.commit).tree).sha===o.candidateTreeSha&&(!confirmed||confirmed.state==='CONFIRMED'&&confirmed.result.sha===head)?'MATCH':'MISMATCH',head,o.prNumber);
  }
  return result(head===o.candidateSha&&p.state==='closed'&&p.merged===true&&p.merge_commit_sha===head?'MATCH':'MISMATCH',head,o.prNumber);
 };
}
