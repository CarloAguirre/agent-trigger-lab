import test from 'node:test';
import assert from 'node:assert/strict';
import {initialMultiExecution,reserveReady,advanceLease,recordIntegrated,integrationBranch} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
import {verifyIntegrationCandidate} from '../apps/api/dist/modules/multi-agent/domain/integration-policy.js';
import {localCdSteps} from '@agent/contracts';
const id='12345678-1234-1234-1234-123456789abc',base='a'.repeat(40),head='b'.repeat(40),candidate='c'.repeat(40),repo='Example/sandbox';
const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
const task=(id,dependencies=[])=>({id,paths:['src/'+id+'.ts'],dependencies,mode:'AGENT',blockers:[],objective:id,acceptance:['CI'],validation:'CI',principles:['prove-it-works']});
const plan={activities:[task('api'),task('web'),task('test',['api','web'])],order:['api','web','test'],agents:['a','b'].map(id=>({id,provider:'chatgpt',state:'AVAILABLE',capabilities:caps}))};
const policy={repository:repo,workflowId:3};
function fixture(){
 const r=reserveReady(initialMultiExecution(id,id,'d'.repeat(64),base,2),0,plan,1000,60000),[lease,other]=r.leases;
 let s=r.snapshot;for(const phase of ['DEVELOPING','PR_OPEN','VERIFYING','INTEGRATING'])s=advanceLease(s,s.version,lease.leaseId,lease.agentId,phase,1001);
 const files=[{filename:'src/api.ts',status:'modified'}];
 const obs={repository:repo,workflowId:3,integrationHead:base,activityBranchHead:head,pr:{number:7,repository:repo,state:'open',draft:false,headBranch:lease.branch,headSha:head,baseBranch:integrationBranch(id),baseSha:base,policy:'ALLOWED'},activityCommit:{sha:head,parents:[base],files,filesComplete:true},candidate:{sha:candidate,parents:[base,head],files,filesComplete:true},ci:{id:'12',repository:repo,workflowId:3,headSha:candidate,status:'completed',conclusion:'success'},localCd:{jobId:id,commit:candidate,runId:'12',profile:'npm-build-test',at:new Date(1001).toISOString(),status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))}};
 return {s,lease,other,obs};
}
test('Combined candidate must match current integration base, PR, exact paths, CI and CD',()=>{
 const {s,lease,obs}=fixture(),verify=o=>verifyIntegrationCandidate(s,lease,plan.activities[0],policy,o);
 assert.equal(verify(obs).candidateSha,candidate);
 for(const patch of [
  {integrationHead:'e'.repeat(40)},
  {pr:{...obs.pr,policy:'REVIEW_REQUIRED'}},
  {activityCommit:{...obs.activityCommit,parents:[base,head]}},
  {activityCommit:{...obs.activityCommit,filesComplete:false}},
  {candidate:{...obs.candidate,parents:[head,base]}},
  {candidate:{...obs.candidate,files:[{filename:'src/web.ts',status:'modified'}]}},
  {ci:{...obs.ci,headSha:head}},
  {ci:{...obs.ci,workflowId:4}},
  {localCd:{...obs.localCd,commit:head}},
  {localCd:{...obs.localCd,runId:'13'}}
 ])assert.throws(()=>verify({...obs,...patch}));
});
test('Only exact observed integrated SHA releases reservation; independent branch remains reserved',()=>{
 const {s,lease,other,obs}=fixture(),complete=sha=>recordIntegrated(s,s.version,lease.leaseId,lease.agentId,plan.activities[0],policy,obs,sha,1002);
 assert.throws(()=>complete(head),/Promotion SHA mismatch/);
 const next=complete(candidate);
 assert.equal(next.integrationSha,candidate);assert.equal(next.integrations.length,1);assert.equal(next.leases.length,1);assert.equal(next.leases[0].leaseId,other.leaseId);
 assert.equal(next.records.find(r=>r.activityId==='api').phase,'INTEGRATED');
 assert.deepEqual(reserveReady(next,next.version,plan,1003,60000).leases,[]);
 assert.throws(()=>verifyIntegrationCandidate(next,other,plan.activities[1],policy,obs));
});
