import test from 'node:test';
import assert from 'node:assert/strict';
import {createGithubActivityAdapter} from '../apps/api/dist/modules/multi-agent/infrastructure/github-activity.js';
import {initialMultiExecution,reserveReady,advanceLease,integrationBranch} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
const projectId='12345678-1234-1234-1234-123456789abc',baseSha='a'.repeat(40),head='b'.repeat(40),repository='Example/sandbox',baseBranch='main',workflowId=5,workflowPath='.github/workflows/ci.yml';
const config={repository,baseSha,baseBranch,workflowId,workflowPath};
const task={id:'api',mode:'AGENT',paths:['src/api.ts'],dependencies:[],blockers:[],objective:'Implement',validation:'CI',acceptance:['CI'],principles:['prove-it-works']};
const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
function fixture(){
 const s=initialMultiExecution(projectId,projectId,'c'.repeat(64),baseSha,2);
 const refs=new Map([['main',baseSha]]),calls=[],prs=new Map();let files=[{filename:'src/api.ts',status:'modified'}],ambiguous=false;
 const ref=(name,sha)=>({ref:'refs/heads/'+name,object:{type:'commit',sha}});
 const gh=async args=>{
  calls.push(args);const path=args[1].replace('repos/'+repository+'/','');
  if(path.startsWith('git/ref/heads/')){const name=decodeURIComponent(path.slice('git/ref/heads/'.length));if(!refs.has(name))throw Error('Missing ref');return ref(name,refs.get(name))}
  if(path==='actions/workflows/5')return {id:5,path:workflowPath,state:'active'};
  if(path==='git/refs'){const name=args.find(x=>x.startsWith('ref=refs/heads/')).slice(15),sha=args.find(x=>x.startsWith('sha=')).slice(4);if(refs.has(name))throw Error('Already exists');refs.set(name,sha);if(ambiguous)throw Error('Timeout after write');return ref(name,sha)}
  if(path.startsWith('commits/'))return {sha:head,parents:[{sha:baseSha}],files};
  if(path==='pulls'){
   const h=args.find(x=>x.startsWith('head=')).slice(5),b=args.find(x=>x.startsWith('base=')).slice(5);
   const p={number:1,state:'open',draft:false,head:{ref:h,sha:refs.get(h),repo:{full_name:repository}},base:{ref:b,sha:refs.get(b),repo:{full_name:repository}}};prs.set(1,p);return p;
  }
  if(path==='pulls/1')return prs.get(1);
  throw Error('Unexpected request '+path);
 };
 return {s,refs,calls,adapter:createGithubActivityAdapter(config,gh,()=>1000),setFiles:x=>{files=x},setAmbiguous:()=>{ambiguous=true}};
}
const fence=async()=>{};
const reserve=s=>reserveReady(s,s.version,{activities:[task],order:[task.id],agents:[{id:'a',provider:'chatgpt',state:'AVAILABLE',capabilities:caps}]},1000,60000);
test('GitHub adapter creates integration and activity refs at exact bases and opens scoped PR only',async()=>{
 const f=fixture();assert.equal((await f.adapter.createIntegration(f.s,fence)).sha,baseSha);
 const r=reserve(f.s),l=r.leases[0];
 await f.adapter.createActivity(r.snapshot,l,fence);f.refs.set(l.branch,head);
 const next=advanceLease(r.snapshot,r.snapshot.version,l.leaseId,l.agentId,'DEVELOPING',1001);
 const pr=await f.adapter.openPullRequest(next,l,task,fence);
 assert.equal(pr.headSha,head);assert.equal(pr.baseBranch,integrationBranch(projectId));assert.equal(f.refs.get('main'),baseSha);
 const writes=f.calls.filter(c=>c.includes('POST'));assert.equal(writes.length,3);
 assert.ok(writes.every(c=>!c.includes('PATCH')&&!c.includes('DELETE')&&!c[1].includes('/merge')));
});
test('Mutation fence, changed base, out-of-scope commit and ambiguous branch stop without retry',async()=>{
 const f=fixture();await assert.rejects(()=>f.adapter.createIntegration(f.s,async()=>{throw Error('Stopped')}),/Stopped/);assert.equal(f.calls.filter(c=>c.includes('POST')).length,0);
 await f.adapter.createIntegration(f.s,fence);const r=reserve(f.s),l=r.leases[0];await f.adapter.createActivity(r.snapshot,l,fence);
 f.refs.set(l.branch,head);const next=advanceLease(r.snapshot,r.snapshot.version,l.leaseId,l.agentId,'DEVELOPING',1001);
 f.setFiles([{filename:'src/other.ts',status:'modified'}]);await assert.rejects(()=>f.adapter.openPullRequest(next,l,task,fence),/not scoped/);
 f.refs.set('main','e'.repeat(40));await assert.rejects(()=>f.adapter.openPullRequest(next,l,task,fence),/Base or CI changed/);
 assert.equal(f.calls.filter(c=>c[1].endsWith('/pulls')).length,0);
 const a=fixture();a.setAmbiguous();await assert.rejects(()=>a.adapter.createIntegration(a.s,fence),/Timeout/);assert.equal(a.calls.filter(c=>c.includes('POST')).length,1);assert.equal(a.refs.get(integrationBranch(projectId)),baseSha);
});
