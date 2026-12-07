import test from 'node:test';
import assert from 'node:assert/strict';
import {createGithubNativeMergeAdapter} from '../apps/api/dist/modules/multi-agent/infrastructure/github-native-merge.js';
import {initialMultiExecution,integrationBranch,reserveReady,advanceLease} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
import {beginRemote,confirmRemote,remoteKey} from '../apps/api/dist/modules/multi-agent/domain/remote-journal.js';
import {candidateBranch} from '../apps/api/dist/modules/multi-agent/domain/candidate-branch.js';
import {localCdSteps} from '@agent/contracts';
const id='12345678-1234-1234-1234-123456789abc',repo='Example/sandbox',base='a'.repeat(40),head='b'.repeat(40),candidate='c'.repeat(40),tree='d'.repeat(40),actual='e'.repeat(40),workflowPath='.github/workflows/ci.yml';
const t={id:'api',mode:'AGENT',paths:['src/api.ts'],dependencies:[],blockers:[],objective:'Implement',validation:'CI',acceptance:['CI'],principles:['prove-it-works']};
const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
function fixture(){
 let s=initialMultiExecution(id,id,'f'.repeat(64),base,2);
 const finish=(o,r)=>{s=beginRemote(s,o,1000);s=confirmRemote(s,o.key,r,1000)};
 finish({kind:'INTEGRATION_REF',key:remoteKey('INTEGRATION_REF',id),branch:integrationBranch(id),baseSha:base},{sha:base});
 const reserved=reserveReady(s,s.version,{activities:[t],order:['api'],agents:[{id:'a',provider:'chatgpt',state:'AVAILABLE',capabilities:caps}]},1000,60000);s=reserved.snapshot;const l=reserved.leases[0];
 const common={leaseId:l.leaseId,activityId:l.activityId,baseSha:base};
 finish({...common,kind:'ACTIVITY_REF',key:remoteKey('ACTIVITY_REF',l.leaseId),branch:l.branch},{sha:base});
 s=advanceLease(s,s.version,l.leaseId,l.agentId,'DEVELOPING',1000);
 finish({...common,kind:'PR_OPEN',key:remoteKey('PR_OPEN',l.leaseId),branch:l.branch,headSha:head},{sha:base,headSha:head,prNumber:7});
 for(const phase of ['PR_OPEN','VERIFYING','INTEGRATING'])s=advanceLease(s,s.version,l.leaseId,l.agentId,phase,1000);
 const branch=candidateBranch(id,l,base,head),p={branch,sha:candidate,prNumber:7,integrationBase:base,activityHead:head};
 finish({...common,kind:'CANDIDATE',key:remoteKey('CANDIDATE',l.leaseId),branch,headSha:head,prNumber:7},{sha:candidate});
 const o={...common,kind:'NATIVE_MERGE',key:remoteKey('NATIVE_MERGE',l.leaseId),branch,headSha:head,prNumber:7,candidateSha:candidate,candidateTreeSha:tree,ciRunId:'11',localCd:{jobId:id,commit:candidate,runId:'11',status:'PASS',profile:'npm-build-test',at:new Date(1000).toISOString(),steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))}};
 const pending=beginRemote(s,o,1001);
 let merged=false,actualTree=tree,policy='ALLOWED',ci='success',failResponse=false;
 const refs=new Map([['main',base],[integrationBranch(id),base],[l.branch,head],[branch,candidate]]),calls=[];
 const gh=async args=>{
  calls.push(args);const path=args[1].replace('repos/'+repo+'/','');
  if(path.startsWith('git/ref/heads/')){const b=decodeURIComponent(path.slice(14));return {ref:'refs/heads/'+b,object:{type:'commit',sha:refs.get(b)}}}
  if(path==='actions/workflows/5')return {id:5,path:workflowPath,state:'active'};
  if(path==='pulls/7')return {number:7,state:merged?'closed':'open',merged,draft:false,merge_commit_sha:merged?actual:null,head:{ref:l.branch,sha:head,repo:{full_name:repo}},base:{ref:integrationBranch(id),sha:refs.get(integrationBranch(id)),repo:{full_name:repo}}};
  if(path==='pulls/7/merge'){assert.ok(args.includes('PUT')&&args.includes('sha='+head)&&args.includes('merge_method=merge'));assert.ok(!args.join(' ').includes('force'));merged=true;refs.set(integrationBranch(id),actual);if(failResponse)throw Error('Connection lost');return {merged:true,sha:actual}}
  if(path.startsWith('commits/')){const sha=path.slice(8,48);return {sha,parents:[{sha:base},{sha:head}],commit:{tree:{sha:sha===actual?actualTree:tree}}}}
  if(path.startsWith('compare/'))return {base_commit:{sha:base},merge_base_commit:{sha:base},status:'ahead',files:[{filename:'src/api.ts',status:'modified'}]};
  if(path.startsWith('actions/workflows/5/runs?'))return {workflow_runs:ci==='pending'?[]:[{id:12,head_sha:actual,head_branch:integrationBranch(id),workflow_id:5,event:'push',run_attempt:1,status:'completed',conclusion:ci}]};
  if(path==='actions/runs/12/jobs?per_page=100')return {total_count:1,jobs:[{head_sha:actual,conclusion:'success'}]};
  throw Error('Unexpected path '+path);
 };
 const adapter=createGithubNativeMergeAdapter({repository:repo,baseBranch:'main',baseSha:base,workflowId:5,workflowPath},async()=>policy,gh,()=>1001);
 return {s,pending,l,o,p,adapter,calls,refs,setPolicy:v=>policy=v,setTree:v=>actualTree=v,setCi:v=>ci=v,loseResponse:()=>failResponse=true};
}
const fence=async()=>{};
test('Native merge uses guarded PR endpoint, verifies exact tree and observes actual merge CI',async()=>{
 const f=fixture();assert.equal(await f.adapter.prepareTree(f.s,f.l,t,f.p),tree);
 await assert.rejects(()=>f.adapter.merge(f.s,f.l,t,f.o,fence),/not durably authorized/);
 assert.equal(await f.adapter.merge(f.pending,f.l,t,f.o,fence),actual);
 assert.equal(f.refs.get('main'),base);
 const confirmed=confirmRemote(f.pending,f.o.key,{sha:actual},1002);
 f.setCi('pending');assert.equal((await f.adapter.observe(confirmed,f.l,t,f.o,actual)).phase,'WAITING_CI');
 f.setCi('success');assert.equal((await f.adapter.observe(confirmed,f.l,t,f.o,actual)).observation.ci.headSha,actual);
 assert.equal(f.calls.filter(a=>a.includes('PUT')).length,1);
});
test('Changed PR policy prevents merge; wrong result tree or lost response never retries',async()=>{
 const f=fixture();f.setPolicy('REVIEW_REQUIRED');await assert.rejects(()=>f.adapter.merge(f.pending,f.l,t,f.o,fence),/no longer allows/);assert.equal(f.calls.filter(a=>a.includes('PUT')).length,0);
 const g=fixture();g.setTree('9'.repeat(40));await assert.rejects(()=>g.adapter.merge(g.pending,g.l,t,g.o,fence),/differs from approved/);assert.equal(g.calls.filter(a=>a.includes('PUT')).length,1);
 const h=fixture();h.loseResponse();await assert.rejects(()=>h.adapter.merge(h.pending,h.l,t,h.o,fence),/Connection lost/);assert.equal(h.calls.filter(a=>a.includes('PUT')).length,1);
});
