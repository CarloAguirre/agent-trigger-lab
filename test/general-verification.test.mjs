import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyRefs,verifyInitialRefs,verifyScopedCommit,selectCiRun,verifyCiJobs,verifyRepairRun} from '../apps/api/dist/modules/orchestration/domain/general-verification.js';
const base='a'.repeat(40),head='b'.repeat(40),scope={base,activityBase:base,branch:'experiment/project-fixture',workflowId:42,workflowPath:'.github/workflows/ci.yml',paths:['apps/api/src/main.ts']};
const ref=sha=>({commit:{sha}}),workflow={path:scope.workflowPath,state:'active'};
const run={id:123,head_sha:head,head_branch:scope.branch,workflow_id:42,event:'push',run_attempt:1,status:'completed',conclusion:'success'};
test('General verification binds refs, commit parent and exact reviewed paths',()=>{
 assert.equal(verifyRefs(scope,ref(base),ref(head),workflow,head),head);
 verifyInitialRefs(scope,ref(base),workflow);
 assert.throws(()=>verifyRefs(scope,ref(head),ref(head),workflow),/workflow cambió/);
 assert.throws(()=>verifyRefs(scope,ref(base),ref(head),workflow,base),/workflow cambió/);
 const commit={sha:head,parents:[{sha:base}],files:[{filename:scope.paths[0],status:'modified'}]};
 verifyScopedCommit(scope,head,commit);
 assert.throws(()=>verifyScopedCommit(scope,head,{...commit,parents:[{sha:head}]}),/padre incorrecto/);
 assert.throws(()=>verifyScopedCommit(scope,head,{...commit,files:[{filename:'.github/workflows/ci.yml',status:'modified'}]}),/fuera del alcance/);
});
test('General verification accepts only correlated first-attempt CI and complete jobs',()=>{
 assert.equal(selectCiRun(scope,head,{workflow_runs:[{...run,head_branch:'main'}]}),undefined);
 assert.deepEqual(selectCiRun(scope,head,{workflow_runs:[run]}),{id:123,status:'completed',conclusion:'success'});
 for(const runs of [[run,run],[{...run,run_attempt:2}]])assert.throws(()=>selectCiRun(scope,head,{workflow_runs:runs}),/CI ambiguo/);
 assert.throws(()=>selectCiRun(scope,head,{workflow_runs:[run]},'124'),/CI ambiguo/);
 verifyCiJobs(head,{total_count:2,jobs:[{head_sha:head,conclusion:'success'},{head_sha:head,conclusion:'skipped'}]});
 assert.throws(()=>verifyCiJobs(head,{total_count:2,jobs:[{head_sha:head,conclusion:'success'}]}),/incompleta/);
 assert.throws(()=>verifyCiJobs(head,{jobs:[{head_sha:base,conclusion:'success'}]}),/incompleta/);
 verifyRepairRun(scope,head,head,{...run,conclusion:'failure'});
 assert.throws(()=>verifyRepairRun(scope,head,head,run),/fallo confirmado/);
});
