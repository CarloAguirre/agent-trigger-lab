import test from 'node:test';
import assert from 'node:assert/strict';
import {createGithubActivityAdapter} from '../apps/api/dist/modules/multi-agent/infrastructure/github-activity.js';
import {initialMultiExecution,reserveReady,advanceLease,integrationBranch} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
import {candidateBranch} from '../apps/api/dist/modules/multi-agent/domain/candidate-branch.js';
const id='12345678-1234-1234-1234-123456789abc',base='a'.repeat(40),head='b'.repeat(40),candidate='c'.repeat(40),tree='d'.repeat(40),repo='Example/sandbox',workflowPath='.github/workflows/ci.yml';
const task={id:'api',mode:'AGENT',paths:['src/api.ts'],dependencies:[],blockers:[],objective:'Implement',validation:'CI',acceptance:['CI'],principles:['prove-it-works']};
const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
function fixture(diverged=false){
 const r=reserveReady(initialMultiExecution(id,id,'e'.repeat(64),base,2),0,{activities:[task],order:['api'],agents:[{id:'a',provider:'chatgpt',state:'AVAILABLE',capabilities:caps}]},1000,60000),l=r.leases[0];
 let s=r.snapshot;for(const phase of ['DEVELOPING','PR_OPEN','VERIFYING','INTEGRATING'])s=advanceLease(s,s.version,l.leaseId,l.agentId,phase,1001);
 if(diverged)s={...s,integrationSha:'f'.repeat(40)};
 const b=s.integrationSha,branch=candidateBranch(id,l,b,head),refs=new Map([['main',base],[integrationBranch(id),b],[l.branch,head]]),calls=[];
 const files=[{filename:'src/api.ts',status:'modified'}];let diff=files,ci='success',parent=b;
 const ref=(name,sha)=>({ref:'refs/heads/'+name,object:{type:'commit',sha}});
 const gh=async args=>{
  calls.push(args);const path=args[1].replace('repos/'+repo+'/','');
  if(path.startsWith('git/ref/heads/')){const n=decodeURIComponent(path.slice(14));return ref(n,refs.get(n))}
  if(path==='actions/workflows/5')return {id:5,path:workflowPath,state:'active'};
  if(path==='pulls/7')return {number:7,state:'open',draft:false,head:{ref:l.branch,sha:refs.get(l.branch),repo:{full_name:repo}},base:{ref:integrationBranch(id),sha:refs.get(integrationBranch(id)),repo:{full_name:repo}}};
  if(path==='commits/'+head+'?per_page=100')return {sha:head,parents:[{sha:base}],commit:{tree:{sha:tree}},files};
  if(path==='git/commits'){assert.ok(args.includes('tree='+tree)&&args.includes('parents[]='+b)&&args.includes('parents[]='+head));return {sha:candidate}}
  if(path==='git/refs'){const n=args.find(x=>x.startsWith('ref=refs/heads/')).slice(15),sha=args.find(x=>x.startsWith('sha=')).slice(4);refs.set(n,sha);return ref(n,sha)}
  if(path==='merges'){assert.ok(args.includes('base='+branch)&&args.includes('head='+head));refs.set(branch,candidate);return {sha:candidate}}
  if(path==='commits/'+candidate+'?per_page=100')return {sha:candidate,parents:[{sha:parent},{sha:head}]};
  if(path==='compare/'+b+'...'+candidate+'?per_page=100')return {base_commit:{sha:b},merge_base_commit:{sha:b},status:'ahead',files:diff};
  if(path.startsWith('actions/workflows/5/runs?'))return {workflow_runs:ci==='pending'?[]:[{id:12,head_sha:candidate,head_branch:branch,workflow_id:5,event:'push',run_attempt:1,status:'completed',conclusion:ci}]};
  if(path==='actions/runs/12/jobs?per_page=100')return {total_count:1,jobs:[{head_sha:candidate,conclusion:'success'}]};
  throw Error('Unexpected request '+path);
 };
 return {s,l,branch,refs,calls,adapter:createGithubActivityAdapter({repository:repo,baseBranch:'main',baseSha:base,workflowId:5,workflowPath},gh,()=>1000),setDiff:x=>diff=x,setCi:x=>ci=x,setParent:x=>parent=x};
}
const fence=async()=>{};
test('Build exact two-parent candidate from activity tree or disposable merge, without touching integration',async()=>{
 for(const diverged of [false,true]){
  const f=fixture(diverged),p=await f.adapter.prepareCandidate(f.s,f.l,task,7,fence);
  assert.equal(p.branch,f.branch);assert.equal(p.sha,candidate);assert.equal(f.refs.get(integrationBranch(id)),f.s.integrationSha);assert.equal(f.refs.get('main'),base);
  assert.equal(f.calls.some(c=>c[1].endsWith('/merges')),diverged);
  f.setCi('pending');assert.equal((await f.adapter.observeCandidate(f.s,f.l,task,p,async()=> 'UNKNOWN')).phase,'WAITING_CI');
  f.setCi('success');const o=await f.adapter.observeCandidate(f.s,f.l,task,p,async()=> 'ALLOWED');assert.equal(o.observation.ci.headSha,candidate);assert.equal(o.observation.pr.policy,'ALLOWED');
  f.setCi('failure');await assert.rejects(()=>f.adapter.observeCandidate(f.s,f.l,task,p,async()=> 'ALLOWED'),/CI failed/);
 }
});
test('Reject wrong parent, scope, changed PR head and stale candidate',async()=>{
 const f=fixture(),p=await f.adapter.prepareCandidate(f.s,f.l,task,7,fence);
 const observe=()=>f.adapter.observeCandidate(f.s,f.l,task,p,async()=> 'UNKNOWN');
 f.setDiff([{filename:'src/web.ts',status:'modified'}]);await assert.rejects(observe,/outside scope/);
 f.setDiff([{filename:'src/api.ts',status:'modified'}]);f.setParent(head);await assert.rejects(observe,/parents changed/);
 f.setParent(base);f.refs.set(f.l.branch,'f'.repeat(40));await assert.rejects(observe,/refs changed/);
});
