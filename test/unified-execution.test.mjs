import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readUnifiedWorkspace} from '../apps/mcp/dist/resources/unified-workspace.mjs';
import {hash,methodology} from '@agent/contracts/planning';
import {createUnifiedLaunchLifecycle} from '../apps/api/dist/modules/orchestration/services/unified-launch-lifecycle.js';
import {createUnifiedExecutionService} from '../apps/api/dist/modules/orchestration/services/unified-execution.service.js';
import {createUnifiedLocalService} from '../apps/api/dist/modules/orchestration/services/unified-local.service.js';
import {createProjectRunner} from '../apps/api/dist/modules/orchestration/services/general-runner.js';
import {createActivityBridge} from '../apps/mcp/dist/modules/execution/activity-bridge.mjs';
import {unifiedExecutionUri,createUnifiedWorkspaceTools} from '../apps/mcp/dist/modules/workspace/unified-tools.mjs';
import {createLocalCd} from '../apps/api/dist/modules/local-cd/local-cd.service.js';
import {localCdSteps} from '@agent/contracts';
const id='12345678-1234-1234-1234-123456789abc',repo='Example/sandbox',base='a'.repeat(40),head='b'.repeat(40),second='c'.repeat(40),branch='experiment/project-'+id,workflow={id:53,name:'CI',path:'.github/workflows/quality.yaml'};
function fixture(t,localCd){
 const project={id,name:'Synthetic',source:{sha256:'d'.repeat(64)},activities:[{id:'alpha',wbs:'T01',scope:'DEVELOPMENT',title:'First',description:'First task'},{id:'beta',wbs:'T02',scope:'DEVELOPMENT',title:'Second',description:'Second task'},{id:'qa',wbs:'T03',scope:'EXTERNAL',title:'Review',description:'Human QA'}],assumptions:[],stages:[]};
 const config={github:{repository:repo,branch:'main',baseSha:base,workflow,permissions:{push:true}},pstack:{repository:methodology.repository,ref:methodology.commit}};
 const snapshot={schema:2,projectId:id,projectName:project.name,edtSha:project.source.sha256,repository:{name:repo,branch:'main',sha:base,workflow,paths:['src/alpha.ts','src/beta.ts']},methodology,activities:project.activities,assumptions:[],stages:[]};
 const context={...snapshot,contextHash:hash(snapshot)},prepared={phase:'CONTEXT_READY',context,pstackRef:methodology.commit,createdAt:new Date().toISOString()};
 const proposal={contextHash:context.contextHash,activities:project.activities.map((a,i)=>({id:a.id,mode:i===2?'EXTERNAL':'AGENT',objective:'Implement '+a.title,dependencies:i?[project.activities[i-1].id]:[],acceptance:['Behavior observed'],validation:'CI and review',blockers:[],principles:['prove-it-works'],paths:i===2?[]:['src/'+a.id+'.ts']}))};
 const records=new Map(),snapshots=new Map(),scope={files:[],directories:['src'],maxAgentActivities:2};
 let pointer={version:0,integrations:config,planner:null,planRevisionHash:null},runnerState=null,remote=base,ci='in_progress';
 const copy=v=>structuredClone(v);
 const store={async insert(s,p){records.set(s.grant.id,copy(s));snapshots.set(s.contextRevisionHash,copy(p))},async insertRecovery(s){records.set(s.grant.id,copy(s))},async read(i){return copy(records.get(i)??null)},async readPlanning(i,rev){return copy(snapshots.get(rev)??null)},async compareAndSet(i,v,next,plan){if(records.get(i)?.version!==v)return false;records.set(i,copy(next));if(plan)snapshots.set(next.planRevisionHash,copy(plan));return true}};
 const lifecycle=createUnifiedLaunchLifecycle(store),activity=createActivityBridge(),calls=[];
 const gh=async a=>{calls.push(a);const p=a[1];assert.ok(p.startsWith('repos/'+repo+'/'));
  if(p.endsWith('/branches/main'))return {commit:{sha:base}};
  if(p.includes('/branches/'))return {commit:{sha:remote}};
  if(p.endsWith('/actions/workflows/53'))return {...workflow,state:'active'};
  if(p.endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:base}};
  if(p.endsWith('/commits/'+head))return {sha:head,parents:[{sha:base}],files:[{filename:'src/alpha.ts',status:'added'}]};
  if(p.endsWith('/commits/'+second))return {sha:second,parents:[{sha:head}],files:[{filename:'src/beta.ts',status:'added'}]};
  if(p.includes('/runs?'))return {workflow_runs:[{id:remote===head?100:101,head_sha:remote,head_branch:branch,workflow_id:53,event:'push',run_attempt:1,status:ci==='in_progress'?'in_progress':'completed',conclusion:ci==='in_progress'?null:ci}]};
  if(p.includes('/jobs?'))return {total_count:1,jobs:[{name:'custom-check',head_sha:remote,conclusion:'success'}]};
  throw Error('Unexpected '+p)};
 const runner=createProjectRunner('unused',{storage:{read:async()=>copy(runnerState),write:async(previous,next)=>{assert.deepEqual(previous,runnerState);runnerState=copy(next);return copy(next)}},planner:{get:()=>pointer.planner},projects:{get:()=>project},integrations:{get:()=>config},gh,bridge:async d=>activity.admin(d),interval:10,localCd});
 t.after(()=>runner.close());
 const coordinator=createUnifiedExecutionService({lifecycle,read:store.read,readPlanning:store.readPlanning,project:async()=>project,current:async()=>copy(pointer),runner,assertOwned:()=>{},promote:async(i,v,h,now)=>{
  const row=records.get(i);assert.equal(row.version,v);assert.equal(row.executionAuthorized,true);assert.equal(pointer.version,row.projectVersion);assert.equal(h,row.decision.proposalHash);
  const reviewed={...snapshots.get(row.planRevisionHash),phase:'PLAN_REVIEWED',reviewedAt:new Date(now).toISOString()},revision=hash(reviewed);
  pointer={...pointer,version:pointer.version+1,planner:copy(reviewed),planRevisionHash:revision};
  snapshots.set(revision,copy(reviewed));records.set(i,{...row,version:v+1,promotedRevisionHash:revision});return revision;
 }});
 const local=createUnifiedLocalService({lifecycle,execution:coordinator,recoverySource:async(i,rev)=>[...records.values()].find(s=>s.grant.projectId===i&&s.promotedRevisionHash===rev&&s.phase==='STOPPED')??null,runner:i=>runner.get(i),active:async()=>[...records.values()].find(r=>!['STOPPED','EXPIRED'].includes(r.phase))??null,project:async()=>project,current:async()=>copy(pointer),prepare:async()=>prepared,assertIdle:async()=>{},assertOwned:()=>{}});
 const client={link:lifecycle.link,status:lifecycle.panelStatus,context:lifecycle.planningContext,submit:async(...args)=>(await lifecycle.registerPlan(...args)).status,start:coordinator.start,stop:async(i,s)=>{await lifecycle.panelStatus(i,s);return coordinator.stop(i)}};
 const tools=createUnifiedWorkspaceTools(client,Date.now,activity);
 async function until(fn){for(let i=0;i<300;i++){const x=await runner.get(id);if(fn(x))return x;await new Promise(r=>setTimeout(r,10))}throw Error('Runner timeout')}
 async function bind(){
  const issued=await local.issue(id),launchId=issued.status.launchId,bootstrap=/bootstrap ([a-f0-9]{64})\./.exec(issued.prompt)[1];
  assert.match(issued.prompt,/start_unified_execution_v81/);assert.doesNotMatch(issued.prompt,/handoff/);
  const call=async(name,args)=>(await tools.call(name,args)).result;
  const opened=await call('open_project_workspace_v81',{launchId,bootstrap});
  const model={launchId,planningKey:opened.structuredContent.planningKey},view={launchId,viewKey:opened._meta.unifiedView.viewKey};
  assert.equal((await call('get_unified_plan_context_v81',model)).structuredContent.context.contextHash,context.contextHash);
  if(opened.structuredContent.phase==='LINKED')assert.equal((await call('submit_unified_plan_v81',{...model,proposal})).structuredContent.phase,'PLAN_VALIDATED');
  else {assert.equal(opened.structuredContent.phase,'PLAN_VALIDATED');assert.equal((await call('submit_unified_plan_v81',{...model,proposal})).isError,true);}
  return {call,model,view,launchId,opened};
 }
 async function resumeOnce(handoff){
  const issued=await local.issue(id),launchId=issued.status.launchId,bootstrap=/bootstrap ([a-f0-9]{64})\./.exec(issued.prompt)[1];
  assert.match(issued.prompt,/mediante resume_unified_execution_v81/);assert.doesNotMatch(issued.prompt,/handoff/);
  const call=async(name,args)=>(await tools.call(name,args)).result;
  const args={launchId,bootstrap,...(handoff?{handoff}:{})},opened=await call('resume_unified_execution_v81',args);
  return {call,args,opened,launchId};
 }
 return {lifecycle,coordinator,scope,prepared,proposal,bind,resumeOnce,runner,activity,until,calls,setHead:x=>remote=x,setCi:x=>ci=x,pointer:()=>pointer};
}
test('One Play reserves first task for the panel, gates next on CI, and preserves QA',async t=>{
 const f=fixture(t),{call,model,view,launchId}=await f.bind();
 assert.equal(f.calls.length,0);
 assert.equal((await call('start_unified_execution_v81',{launchId,planningKey:view.viewKey})).isError,true);
 const reserved=await call('start_unified_execution_v81',{...model,handoff:'panel'});
 assert.equal(reserved.structuredContent.phase,'DISPATCH_PENDING');assert.equal(reserved.structuredContent.activity,undefined);
 assert.equal((await call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,'alpha');
 const start=await call('get_unified_next_activity_v81',model);
 assert.equal(start.structuredContent.phase,'READY');assert.equal(start.structuredContent.activity.activityId,'alpha');assert.equal(start.structuredContent.activity.base,base);
 assert.match(start.content[0].text,/READY: actividad autorizada/);assert.match(start.content[0].text,/usa GitHub ahora/);assert.ok(start.content[0].text.includes(JSON.stringify(start.structuredContent.activity)));
 assert.equal(f.pointer().planner.phase,'PLAN_REVIEWED');assert.equal((await f.lifecycle.get(launchId)).phase,'RUNNING');
 assert.equal((await call('start_unified_execution_v81',{...model,handoff:'panel'})).isError,true);
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
 f.setHead(head);await f.until(x=>x?.phase==='WAITING_CI');
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
 f.setCi('success');await f.until(x=>x?.phase==='WAITING_COMMIT'&&x.activityId==='beta');
 let status;for(let i=0;i<100;i++){status=await call('get_unified_workspace_status_v81',view);if(status._meta?.unifiedExecution?.readyActivityId==='beta')break;await new Promise(r=>setTimeout(r,10))}
 assert.equal(status._meta.unifiedExecution.readyActivityId,'beta');
 assert.equal(status._meta.unifiedExecution.workspace.activities[0].phase,'VERIFIED');
 assert.equal((await call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,null);
 const next=await call('get_unified_next_activity_v81',model);assert.equal(next.structuredContent.activity.activityId,'beta');assert.equal(next.structuredContent.activity.base,head);
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
 f.setHead(second);await f.until(x=>x?.phase==='HUMAN_REQUIRED');
 let end;for(let i=0;i<100;i++){end=await call('get_unified_workspace_status_v81',view);if(end.structuredContent?.phase==='STOPPED')break;await new Promise(r=>setTimeout(r,10))}
 assert.equal(end.structuredContent.phase,'STOPPED');
 assert.equal(end._meta.unifiedExecution.workspace.activities[1].phase,'VERIFIED');
 assert.equal(end._meta.unifiedExecution.workspace.activities[2].phase,'HUMAN_REQUIRED');
 assert.equal(f.calls.filter(a=>a.includes('POST')).length,1);
 assert.equal((await call('get_unified_next_activity_v81',model)).isError,true);
});
test('Preview grant cannot dispatch; actual Stop revokes first activity and prevents more delivery',async t=>{
 const f=fixture(t),issued=await f.lifecycle.issue(f.prepared,f.scope,0),linked=await f.lifecycle.link(issued.status.launchId,issued.bootstrap);
 await f.lifecycle.registerPlan(issued.status.launchId,linked.session,f.proposal);
 await assert.rejects(()=>f.coordinator.start(issued.status.launchId,linked.session),/no disponible/);assert.equal(f.calls.length,0);
 await f.lifecycle.stop(issued.status.launchId);
 const {call,model,view}=await f.bind();assert.equal((await call('start_unified_execution_v81',{...model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await call('stop_unified_execution_v81',{...view,viewKey:model.planningKey})).isError,true);
 assert.equal((await call('stop_unified_execution_v81',view)).structuredContent.phase,'STOPPED');
 assert.equal((await f.runner.get(id)).phase,'STOPPED');assert.equal((await call('get_unified_next_activity_v81',model)).isError,true);
 assert.equal(f.calls.filter(a=>a.includes('POST')).length,1);
});

test('Fresh Play resumes stopped execution with same reviewed revision and no branch recreation or replan',async t=>{
 const f=fixture(t),first=await f.bind();
 assert.equal((await first.call('start_unified_execution_v81',{...first.model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await first.call('get_unified_next_activity_v81',first.model)).structuredContent.phase,'READY');
 const revision=f.pointer().planRevisionHash;
 assert.equal((await first.call('stop_unified_execution_v81',first.view)).structuredContent.phase,'STOPPED');
 const second=await f.bind();assert.notEqual(second.launchId,first.launchId);
 assert.equal((await second.call('start_unified_execution_v81',{...second.model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 const result=await second.call('get_unified_next_activity_v81',second.model);
 assert.equal(result.structuredContent.phase,'READY');assert.equal(result.structuredContent.activity.activityId,'alpha');assert.equal(result.structuredContent.activity.base,base);
 assert.equal(f.pointer().planRevisionHash,revision);assert.equal(f.calls.filter(a=>a.includes('POST')).length,1);
 assert.equal((await first.call('get_unified_next_activity_v81',first.model)).isError,true);
 await f.coordinator.stop(first.launchId); // stale launch must not stop its successor
 assert.equal((await f.runner.get(id)).phase,'WAITING_COMMIT');
});

test('Recovery reconciles an existing scoped commit without issuing a duplicate task, then continues on a fresh Play',async t=>{
 const f=fixture(t),first=await f.bind();assert.equal((await first.call('start_unified_execution_v81',{...first.model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await first.call('get_unified_next_activity_v81',first.model)).structuredContent.phase,'READY');
 await first.call('stop_unified_execution_v81',first.view);f.setHead(head);
 const resumed=await f.bind(),start=await resumed.call('start_unified_execution_v81',{...resumed.model,handoff:'panel'});
 assert.equal(start.structuredContent.phase,'RECONCILING');assert.equal(start.structuredContent.activity,undefined);
 await f.until(x=>x?.phase==='WAITING_CI');assert.equal((await resumed.call('get_unified_next_activity_v81',resumed.model)).structuredContent.phase,'RECONCILING');
 f.setCi('success');await f.until(x=>x?.phase==='NEXT_READY');
 assert.equal((await f.coordinator.observe(resumed.launchId)).phase,'STOPPED');
 const continued=await f.bind();assert.equal((await continued.call('start_unified_execution_v81',{...continued.model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 const next=await continued.call('get_unified_next_activity_v81',continued.model);
 assert.equal(next.structuredContent.activity.activityId,'beta');assert.equal(next.structuredContent.activity.base,head);
 assert.equal(f.calls.filter(a=>a.includes('POST')).length,1);
});
test('Graceful runner shutdown retains non-secret context-claim evidence',async t=>{
 const f=fixture(t),first=await f.bind();assert.equal((await first.call('start_unified_execution_v81',{...first.model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await first.call('get_unified_next_activity_v81',first.model)).structuredContent.phase,'READY');
 await f.runner.close();const interrupted=await f.runner.get(id);
 assert.equal(interrupted.phase,'INTERRUPTED');assert.equal(interrupted.contextObservation.claimed,1);assert.equal(interrupted.contextObservation.requests,1);
 assert.ok(!JSON.stringify(interrupted.contextObservation).includes(first.model.planningKey));
});

test('Recovery opener reserves the approved activity for the verified panel without consuming its context',async t=>{
 const f=fixture(t),first=await f.bind();
 assert.equal((await first.call('start_unified_execution_v81',{...first.model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await first.call('get_unified_next_activity_v81',first.model)).structuredContent.phase,'READY');
 const revision=f.pointer().planRevisionHash;
 f.setHead(head);await f.until(x=>x?.phase==='WAITING_CI');f.setCi('success');await f.until(x=>x?.phase==='WAITING_COMMIT'&&x.activityId==='beta');
 await first.call('stop_unified_execution_v81',first.view);
 const second=await f.resumeOnce(),{opened}=second;
 assert.equal(opened.structuredContent.phase,'RUNNING');assert.equal(opened.structuredContent.execution.phase,'DISPATCH_PENDING');assert.equal(opened.structuredContent.execution.activity,undefined);
 const view={launchId:second.launchId,viewKey:opened._meta.unifiedView.viewKey};
 assert.equal((await second.call('get_unified_next_activity_v81',{launchId:second.launchId,planningKey:opened.structuredContent.planningKey})).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await second.call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,null);
 assert.equal((await second.call('claim_unified_panel_activity_v81',{...view,activityId:view.launchId})).structuredContent.phase,'PANEL_READY');
 assert.equal((await second.call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,'beta');
 const offer=await second.call('claim_unified_panel_activity_v81',{...view,activityId:'beta'});
 assert.equal(offer.structuredContent.phase,'OFFERED');assert.equal(offer.structuredContent.activity,undefined);
 const delivered=await second.call('get_unified_next_activity_v81',{launchId:view.launchId,planningKey:offer._meta.unifiedOffer.code});
 assert.equal(delivered.structuredContent.activity.activityId,'beta');assert.equal(delivered.structuredContent.activity.base,head);
 assert.equal((await second.call('get_unified_next_activity_v81',{launchId:second.launchId,planningKey:opened.structuredContent.planningKey})).structuredContent.phase,'WAITING');
 assert.equal(f.pointer().planRevisionHash,revision);assert.equal(f.calls.filter(a=>a.includes('POST')).length,1);
 const key=opened.structuredContent.planningKey,viewKey=opened._meta.unifiedView.viewKey;
 assert.notEqual(key,viewKey);assert.ok(!JSON.stringify(opened.content).includes(key));assert.ok(!JSON.stringify(opened.structuredContent).includes(viewKey));
 assert.equal((await second.call('resume_unified_execution_v81',second.args)).isError,true);
 assert.equal((await second.call('start_unified_execution_v81',{launchId:second.launchId,planningKey:key})).isError,true);
 assert.equal((await second.call('get_unified_workspace_status_v81',{launchId:second.launchId,viewKey})).structuredContent.phase,'RUNNING');
});

test('Panel handoff reserves the first activity and notifies once; CI gates the next and QA stops delivery',async t=>{
 const f=fixture(t),{call,model,view}=await f.bind();
 assert.equal((await call('start_unified_execution_v81',{...model,handoff:'invalid'})).isError,true);
 const start=await call('start_unified_execution_v81',{...model,handoff:'panel'});
 assert.equal(start.structuredContent.phase,'DISPATCH_PENDING');assert.equal(start.structuredContent.activity,undefined);
 assert.equal((await call('start_unified_execution_v81',{...model,handoff:'panel'})).isError,true);
 const first=await call('get_unified_workspace_status_v81',view);
 assert.equal(first._meta.unifiedExecution.readyActivityId,'alpha');
 assert.equal((await call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,null);
 assert.equal((await call('get_unified_next_activity_v81',{...model,handoff:'panel'})).isError,true);
 assert.equal((await call('get_unified_next_activity_v81',{...model,extra:true})).isError,true);
 const claimed=await call('get_unified_next_activity_v81',model);
 assert.equal(claimed.structuredContent.activity.activityId,'alpha');assert.equal(claimed.structuredContent.activity.base,base);
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
 f.setHead(head);await f.until(x=>x?.phase==='WAITING_CI');
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
 f.setCi('success');await f.until(x=>x?.phase==='WAITING_COMMIT'&&x.activityId==='beta');
 let next;for(let i=0;i<100;i++){next=await call('get_unified_workspace_status_v81',view);if(next._meta?.unifiedExecution?.readyActivityId==='beta')break;await new Promise(r=>setTimeout(r,10))}
 assert.equal(next._meta.unifiedExecution.readyActivityId,'beta');
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.activity.activityId,'beta');
 f.setHead(second);await f.until(x=>x?.phase==='HUMAN_REQUIRED');
 let end;for(let i=0;i<100;i++){end=await call('get_unified_workspace_status_v81',view);if(end.structuredContent?.phase==='STOPPED')break;await new Promise(r=>setTimeout(r,10))}
 assert.equal(end.structuredContent.phase,'STOPPED');
 assert.equal(end._meta.unifiedExecution.workspace.activities[2].phase,'HUMAN_REQUIRED');
 assert.equal(end._meta.unifiedExecution.readyActivityId,null);
 assert.equal((await call('get_unified_next_activity_v81',model)).isError,true);
});
test('One-call recovery with panel handoff does not claim until next and preserves the reviewed plan',async t=>{
 const f=fixture(t),first=await f.bind();
 assert.equal((await first.call('start_unified_execution_v81',{...first.model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await first.call('get_unified_next_activity_v81',first.model)).structuredContent.phase,'READY');
 const revision=f.pointer().planRevisionHash;
 f.setHead(head);await f.until(x=>x?.phase==='WAITING_CI');f.setCi('success');await f.until(x=>x?.phase==='WAITING_COMMIT'&&x.activityId==='beta');
 await first.call('stop_unified_execution_v81',first.view);
 const second=await f.resumeOnce('panel'),{opened}=second;
 assert.equal(opened.structuredContent.phase,'RUNNING');assert.equal(opened.structuredContent.execution.phase,'DISPATCH_PENDING');assert.equal(opened.structuredContent.execution.activity,undefined);
 const model={launchId:second.launchId,planningKey:opened.structuredContent.planningKey},view={launchId:second.launchId,viewKey:opened._meta.unifiedView.viewKey};
 const status=await second.call('get_unified_workspace_status_v81',view);assert.equal(status._meta.unifiedExecution.readyActivityId,'beta');
 assert.equal((await second.call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,null);
 const next=await second.call('get_unified_next_activity_v81',model);assert.equal(next.structuredContent.activity.activityId,'beta');assert.equal(next.structuredContent.activity.base,head);
 assert.equal(f.pointer().planRevisionHash,revision);assert.equal(f.calls.filter(a=>a.includes('POST')).length,1);
 assert.equal((await second.call('resume_unified_execution_v81',second.args)).isError,true);
 assert.equal((await second.call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
});

test('Verified CI cannot dispatch the next activity before exact local CD evidence',async t=>{
 const cd=createLocalCd(),{key}=cd.pair(repo);t.after(()=>cd.close());
 const f=fixture(t,cd),{call,model}=await f.bind();
 assert.equal((await call('start_unified_execution_v81',{...model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'READY');
 f.setHead(head);f.setCi('success');await f.until(x=>x?.message==='CI aprobado; esperando validación CD local.');
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
 const {job}=cd.poll(key);assert.equal(job.commit,head);
 cd.report(key,{jobId:job.jobId,commit:head,status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))});
 const next=await f.until(x=>x?.activityId==='beta'&&x.phase==='WAITING_COMMIT');
 assert.equal(next.history[0].localCd.status,'PASS');assert.equal(next.localCdRequired,true);
 f.setHead(second);await f.until(x=>x?.message==='CI aprobado; esperando validación CD local.');
 const failure=cd.poll(key).job;cd.report(key,{jobId:failure.jobId,commit:second,status:'FAIL',steps:[{name:'fetch',exitCode:1,durationMs:1}]});
 const blocked=await f.until(x=>x?.phase==='BLOCKED');assert.equal(blocked.localCd.status,'FAIL');assert.equal(blocked.history.length,1);
});

test('Panel-driven execution combines CI and local CD gates through terminal human QA',async t=>{
 const cd=createLocalCd(),{key}=cd.pair(repo);t.after(()=>cd.close());
 const f=fixture(t,cd),{call,model,view}=await f.bind();
 assert.equal((await call('start_unified_execution_v81',{...model,handoff:'panel'})).structuredContent.phase,'DISPATCH_PENDING');
 async function notice(id){let r;for(let i=0;i<100;i++){r=await call('get_unified_workspace_status_v81',view);if(r._meta?.unifiedExecution?.readyActivityId===id)return r;await new Promise(r=>setTimeout(r,10))}assert.fail('No panel dispatch: '+id)}
 async function verify(sha){f.setHead(sha);f.setCi('success');await f.until(x=>x?.message==='CI aprobado; esperando validación CD local.');
  const waiting=await call('get_unified_workspace_status_v81',view);assert.equal(waiting._meta.unifiedExecution.readyActivityId,null);
  assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
  const {job}=cd.poll(key);assert.equal(job.commit,sha);
  cd.report(key,{jobId:job.jobId,commit:sha,status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))});
 }
 await notice('alpha');assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.activity.activityId,'alpha');
 await verify(head);
 await notice('beta');assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.activity.activityId,'beta');
 await verify(second);
 const qa=await f.until(x=>x?.phase==='HUMAN_REQUIRED');assert.equal(qa.history.length,2);assert.ok(qa.history.every(h=>h.localCd?.status==='PASS'));
 let end;for(let i=0;i<100;i++){end=await call('get_unified_workspace_status_v81',view);if(end.structuredContent?.phase==='STOPPED')break;await new Promise(r=>setTimeout(r,10))}
 assert.equal(end.structuredContent.phase,'STOPPED');assert.equal(end._meta.unifiedExecution.workspace.activities[2].phase,'HUMAN_REQUIRED');
 assert.equal(end._meta.unifiedExecution.readyActivityId,null);assert.equal(cd.poll(key).job,null);
 assert.equal((await call('get_unified_next_activity_v81',model)).isError,true);
});


test('r6 model receipt, not the panel offer, consumes each activity; CI/CD and human QA gate subsequent delivery',async t=>{
 const cd=createLocalCd(),{key}=cd.pair(repo);t.after(()=>cd.close());
 const f=fixture(t,cd),{call,model,view}=await f.bind();
 const started=await call('start_unified_execution_v81',model);
 assert.equal(started.structuredContent.phase,'DISPATCH_PENDING');assert.equal(started.structuredContent.activity,undefined);
 assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,0);
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,null);
 assert.equal((await call('claim_unified_panel_activity_v81',{...view,activityId:'alpha'})).isError,true);
 assert.equal((await call('claim_unified_panel_activity_v81',{...view,viewKey:model.planningKey,activityId:view.launchId})).isError,true);
 const probe=await call('claim_unified_panel_activity_v81',{...view,activityId:view.launchId});assert.deepEqual(probe.structuredContent,{phase:'PANEL_READY',launchId:view.launchId});
 assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,0);
 assert.equal((await call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,'alpha');
 const first=await call('claim_unified_panel_activity_v81',{...view,activityId:'alpha'});assert.equal(first.structuredContent.phase,'OFFERED');assert.equal(first.structuredContent.activity,undefined);
 assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,0);
 assert.equal((await call('claim_unified_panel_activity_v81',{...view,activityId:'alpha'})).isError,true);
 assert.equal((await call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.delivery.phase,'OFFERED');
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'DISPATCH_PENDING');
 const firstCode=first._meta.unifiedOffer.code,firstArgs={launchId:view.launchId,planningKey:firstCode};
 assert.notEqual(firstCode,model.planningKey);assert.notEqual(firstCode,view.viewKey);
 assert.equal((await call('start_unified_execution_v81',firstArgs)).isError,true);
 const firstClaim=await call('get_unified_next_activity_v81',firstArgs);assert.equal(firstClaim.structuredContent.phase,'READY');assert.equal(firstClaim.structuredContent.activity.activityId,'alpha');assert.equal(firstClaim.structuredContent.activity.base,base);
 assert.equal((await call('get_unified_next_activity_v81',firstArgs)).isError,true);
 assert.equal((await call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.delivery.phase,'CLAIMED');
 assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,1);
 const args={...view,activityId:'beta'};
 assert.equal((await call('claim_unified_panel_activity_v81',args)).isError,true);
 f.setHead(head);await f.until(x=>x?.phase==='WAITING_CI');
 assert.equal((await call('claim_unified_panel_activity_v81',args)).isError,true);
 f.setCi('success');await f.until(x=>x?.message==='CI aprobado; esperando validación CD local.');
 assert.equal((await call('claim_unified_panel_activity_v81',args)).isError,true);
 const {job}=cd.poll(key);assert.equal(job.commit,head);
 cd.report(key,{jobId:job.jobId,commit:head,status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))});
 await f.until(x=>x?.activityId==='beta'&&x.phase==='WAITING_COMMIT');
 assert.equal((await call('claim_unified_panel_activity_v81',args)).isError,true);
 let notice;for(let i=0;i<100;i++){notice=await call('get_unified_workspace_status_v81',view);if(notice._meta?.unifiedExecution?.readyActivityId==='beta')break;await new Promise(r=>setTimeout(r,10))}
 assert.equal(notice._meta.unifiedExecution.readyActivityId,'beta');
 assert.equal((await call('claim_unified_panel_activity_v81',{...args,viewKey:model.planningKey})).isError,true);
 assert.equal((await call('claim_unified_panel_activity_v81',{...args,activityId:'alpha'})).isError,true);
 const outcomes=await Promise.all([call('claim_unified_panel_activity_v81',args),call('claim_unified_panel_activity_v81',args)]);
 const offer=outcomes.find(x=>x.structuredContent?.phase==='OFFERED');
 assert.ok(offer);assert.equal(outcomes.filter(x=>x.isError).length,1);
 assert.equal(offer.structuredContent.launchId,model.launchId);assert.equal(offer.structuredContent.activityId,'beta');assert.equal(offer.structuredContent.activity,undefined);
 assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,1);
 assert.equal((await call('get_unified_next_activity_v81',firstArgs)).isError,true);
 const nextArgs={launchId:view.launchId,planningKey:offer._meta.unifiedOffer.code};
 const claims=await Promise.all([call('get_unified_next_activity_v81',nextArgs),call('get_unified_next_activity_v81',nextArgs)]);
 const delivered=claims.find(x=>x.structuredContent?.phase==='READY');assert.ok(delivered);assert.equal(claims.filter(x=>x.isError).length,1);
 const a=delivered.structuredContent.activity;
 assert.equal(a.repository,repo);assert.equal(a.branch,branch);assert.equal(a.base,head);assert.deepEqual(a.paths,['src/beta.ts']);
 for(const secret of [view.viewKey,model.planningKey,firstCode,nextArgs.planningKey])assert.ok(!JSON.stringify(delivered).includes(secret));
 assert.equal((await call('get_unified_next_activity_v81',model)).structuredContent.phase,'WAITING');
 f.setHead(second);await f.until(x=>x?.message==='CI aprobado; esperando validación CD local.');
 const secondJob=cd.poll(key).job;assert.equal(secondJob.commit,second);
 cd.report(key,{jobId:secondJob.jobId,commit:second,status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))});
 const qa=await f.until(x=>x?.phase==='HUMAN_REQUIRED');assert.equal(qa.history.length,2);assert.ok(qa.history.every(h=>h.localCd?.status==='PASS'));
 assert.equal((await call('claim_unified_panel_activity_v81',{...args,activityId:'qa'})).isError,true);
});

test('r6 Stop revokes an offered but unconsumed activity without permitting late model retrieval',async t=>{
 const f=fixture(t),{call,model,view}=await f.bind();
 assert.equal((await call('start_unified_execution_v81',model)).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal((await call('claim_unified_panel_activity_v81',{...view,activityId:view.launchId})).structuredContent.phase,'PANEL_READY');
 assert.equal((await call('get_unified_workspace_status_v81',view))._meta.unifiedExecution.readyActivityId,'alpha');
 const offer=await call('claim_unified_panel_activity_v81',{...view,activityId:'alpha'});
 assert.equal(offer.structuredContent.phase,'OFFERED');
 assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,0);
 assert.equal((await call('stop_unified_execution_v81',view)).structuredContent.phase,'STOPPED');
 assert.equal((await call('get_unified_next_activity_v81',{launchId:view.launchId,planningKey:offer._meta.unifiedOffer.code})).isError,true);
 assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,0);
});

test('r9 actual inline workspace script and real MCP runner recovers composer unavailability, then complete one Play through two scoped commits, CI/CD, and terminal human QA under a serialized host',async t=>{
 const cd=createLocalCd(),{key}=cd.pair(repo);t.after(()=>cd.close());
 const f=fixture(t,cd),{call,model,view,opened}=await f.bind();
 const resource=readUnifiedWorkspace(unifiedExecutionUri,true).contents[0];
 assert.deepEqual(resource._meta['openai/ui'],{availableDisplayModes:['inline'],preferredDisplayMode:'inline'});
 const html=resource.text;
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const timers=new Map(),handlers={},queue=[],requests=[],messages=[],claims=[];
 const elements=Object.fromEntries(['status','detail','roadmap','stop','heading','progress'].map(x=>[x,{textContent:'',disabled:true,addEventListener(){},querySelectorAll(){return []},replaceChildren(){}}]));
 let timerId=0,inFlight=null,legacyCalls=0,composerRejected=false;
 const parent={postMessage(m){const request=JSON.parse(JSON.stringify(m));if(request.id!==undefined&&request.method){assert.equal(inFlight,null,'overlapping host RPC');inFlight=request.id;queue.push(request);requests.push(request)}}};
 const window={parent,openai:{sendFollowUpMessage(){legacyCalls++;throw Error('wrong transport')}},addEventListener:(n,fn)=>handlers[n]=fn};
 runInNewContext(script,{window,document:{getElementById:x=>elements[x],createElement:()=>({append(){},dataset:{}})},setTimeout:(fn,ms)=>{const i=++timerId;timers.set(i,{fn,ms});return i},clearTimeout:i=>timers.delete(i)});
 const send=m=>handlers.message({source:parent,data:{jsonrpc:'2.0',...m}});
 const advance=ms=>{for(const [i,t] of [...timers])if(t.ms===ms){timers.delete(i);t.fn()}};
 async function respond(req,result){assert.equal(inFlight,req.id);inFlight=null;send({id:req.id,result})}
 async function step(){
  const req=queue.shift();assert.ok(req,'expected host request');
  if(req.method==='ui/initialize'){await respond(req,{hostCapabilities:{message:{text:{}},experimental:{'openai/message':{}}}});return}
  if(req.method==='tools/call'){await respond(req,await call(req.params.name,req.params.arguments));return}
  assert.equal(req.method,'ui/message');
  assert.deepEqual(Object.keys(req.params).sort(),['content','role']);assert.equal(req.params.role,'user');
  const text=req.params.content[0].text;
  if(!composerRejected){composerRejected=true;assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,0);inFlight=null;send({id:req.id,error:{code:-32000,message:'The composer is unavailable'}});return}
  messages.push(text);
  const args=/launchId ([a-f0-9-]{36}) y planningKey ([a-f0-9]{64})/.exec(text);
  assert.ok(args);assert.equal(args[1],view.launchId);
  assert.ok(!text.includes(view.viewKey));assert.ok(!text.includes(model.planningKey));
  assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,claims.length);
  // Host accepts the request; while it is outstanding, the panel must not poll.
  advance(5000);assert.equal(queue.length,0);
  await respond(req,{});
  const next=await call('get_unified_next_activity_v81',{launchId:args[1],planningKey:args[2]});
  assert.equal(next.structuredContent.phase,'READY');claims.push(next.structuredContent.activity);
 }
 async function drain(){let i=0;while(queue.length){assert.ok(++i<10,'unexpected dispatch loop');await step()}}
 await drain();send({method:'ui/notifications/tool-result',params:opened});await drain();
 assert.equal((await call('start_unified_execution_v81',model)).structuredContent.phase,'DISPATCH_PENDING');
 assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,0);
 advance(5000);await drain();assert.equal(composerRejected,true);assert.equal(messages.length,0);assert.equal(f.activity.admin({action:'session-status',projectId:id}).contextObservation.claimed,0);
 advance(5000);await drain();assert.equal(messages.length,1);assert.equal(claims[0].activityId,'alpha');assert.equal(claims[0].base,base);
 advance(5000);await drain();assert.equal(messages.length,1);
 f.setHead(head);await f.until(x=>x?.phase==='WAITING_CI');advance(5000);await drain();assert.equal(messages.length,1);
 f.setCi('success');await f.until(x=>x?.message==='CI aprobado; esperando validación CD local.');advance(5000);await drain();assert.equal(messages.length,1);
 const one=cd.poll(key).job;assert.equal(one.commit,head);cd.report(key,{jobId:one.jobId,commit:head,status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))});
 await f.until(x=>x?.phase==='WAITING_COMMIT'&&x.activityId==='beta');
 for(let i=0;i<20&&messages.length<2;i++){advance(5000);await drain();if(messages.length<2)await new Promise(r=>setTimeout(r,10))}
 assert.equal(messages.length,2);assert.equal(claims[1].activityId,'beta');assert.equal(claims[1].base,head);
 f.setHead(second);await f.until(x=>x?.message==='CI aprobado; esperando validación CD local.');advance(5000);await drain();assert.equal(messages.length,2);
 const two=cd.poll(key).job;assert.equal(two.commit,second);cd.report(key,{jobId:two.jobId,commit:second,status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))});
 const final=await f.until(x=>x?.phase==='HUMAN_REQUIRED');
 for(let i=0;i<20&&timers.size;i++){advance(5000);await drain();if(timers.size)await new Promise(r=>setTimeout(r,10))}
 assert.equal(final.history.length,2);assert.ok(final.history.every(x=>x.localCd?.status==='PASS'));
 assert.equal(messages.length,2);assert.equal(legacyCalls,0);assert.equal(inFlight,null);assert.equal(timers.size,0);
 assert.equal(f.calls.filter(a=>a.includes('POST')).length,1);
 assert.equal(requests.filter(x=>x.method==='ui/message').length,3);
 const sends=requests.filter(x=>x.method==='ui/message');assert.deepEqual(sends[0].params,sends[1].params);assert.notEqual(sends[0].id,sends[1].id);
});
