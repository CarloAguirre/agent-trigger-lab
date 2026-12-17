import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectEligible,validPaths,genericChanges,selectGeneral} from '../packages/contracts/src/project-policy.mjs';
import {buildContext,validatePlan,methodology} from '../apps/api/src/planner.mjs';
import {createPlanningBridge} from '../apps/mcp/src/planning-bridge.mjs';
import {createActivityBridge} from '../apps/mcp/src/activity-bridge.mjs';
import {createProjectRunner} from '../apps/api/src/project-runner.mjs';
import {observePayload,buildHandoff,contextWarningThreshold} from '../packages/contracts/src/context-observation.mjs';
const id='12345678-1234-1234-1234-123456789abc',repo='Example/sandbox',base='a'.repeat(40),head='b'.repeat(40),branch='experiment/project-'+id,baseBranch='develop',workflow={id:53,path:'.github/workflows/quality.yaml'};
const project={id,name:'Independent sample',source:{sha256:'d'.repeat(64)},activities:[{id:'alpha',wbs:'Z-42',scope:'DEVELOPMENT',title:'First',description:'First task'},{id:'beta',wbs:'W-17',scope:'DEVELOPMENT',title:'Second',description:'Second task'},{id:'qa',wbs:'X-90',scope:'EXTERNAL',title:'Review',description:'Human QA'}],assumptions:[],stages:[]};
const config={github:{repository:repo,branch:baseBranch,baseSha:base,workflow,permissions:{push:true}},pstack:{repository:methodology.repository,ref:methodology.commit},chat:{url:'https://chatgpt.com/c/example-123456'}};
const ctx={schema:2,projectId:id,edtSha:project.source.sha256,contextHash:'e'.repeat(64),repository:{name:repo,branch:baseBranch,sha:base,workflow},methodology,activities:project.activities};
const proposal={contextHash:ctx.contextHash,activities:project.activities.map((a,i)=>({id:a.id,mode:i===2?'EXTERNAL':'AGENT',objective:'Implement '+a.title,dependencies:i?[project.activities[i-1].id]:[],acceptance:['Behavior observed'],validation:'CI and review',blockers:[],principles:['prove-it-works'],paths:i===2?[]:['src/'+a.id+'.ts']}))};
const state={phase:'PLAN_REVIEWED',context:ctx,plan:validatePlan(ctx,proposal),pstackRef:config.pstack.ref,chatUrl:config.chat.url};
test('v7 arbitrary repo/branch/WBS, exact scopes and generic planning exchange',async()=>{
 assert.equal(projectEligible(project,config.github),true);
 for(const x of ['../a','src/*','.github/workflows/ci.yml','.env','src/private.key','a/.git/config'])assert.equal(validPaths([x]),false);
 assert.equal(genericChanges(['src/a.ts'],[{filename:'src/a.ts',status:'modified'}]),true);
 assert.equal(genericChanges(['src/a.ts'],[{filename:'other.ts',status:'modified'}]),false);
 const wrong=structuredClone(proposal);wrong.activities[0].paths=['.github/workflows/ci.yml'];assert.throws(()=>validatePlan(ctx,wrong));
 const b=createPlanningBridge(),j=b.admin({action:'start',context:ctx});assert.throws(()=>b.claim(j.ticket));assert.equal(b.claim(j.ticket,2).repository.name,repo);assert.throws(()=>b.submit(j.ticket,proposal));assert.equal(b.submit(j.ticket,proposal,2).phase,'RECEIVED');
 const context=await buildContext(project,config,{generic:true,gh:async a=>a[1].includes('/git/trees/')?{tree:[{type:'blob',path:'src/a.ts'},{type:'blob',path:'.env'}]}:{sha:a[1].includes('pstack')?methodology.commit:base,commit:{tree:{sha:base}}}});
 assert.equal(context.schema,2);assert.deepEqual(context.repository.paths,['src/a.ts']);
});
function harness(t,settings=config,extra={}){
 const root=mkdtempSync(join(tmpdir(),'general-v7-')),b=createActivityBridge(),calls=[];let remote=base,second='c'.repeat(40),failed=false,invalid=false;const repairHead='f'.repeat(40);
 const gh=async a=>{calls.push(a);const p=a[1];assert.ok(p.startsWith('repos/'+repo+'/'));
 if(p.endsWith('/branches/'+baseBranch))return {commit:{sha:base}};
 if(p.includes('/branches/'))return {commit:{sha:remote}};
 if(p.endsWith('/actions/workflows/53'))return {...workflow,state:'active'};
 if(p.endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:base}};
 if(p.endsWith('/commits/'+head))return {sha:head,parents:[{sha:base}],files:[{filename:invalid?'unexpected.ts':'src/alpha.ts',status:'added'}]};
 if(p.endsWith('/actions/runs/100'))return {head_sha:head,head_branch:branch,workflow_id:53,event:'push',run_attempt:1,status:'completed',conclusion:'failure'};
 if(p.endsWith('/commits/'+repairHead))return {sha:repairHead,parents:[{sha:head}],files:[{filename:'src/alpha.ts',status:'modified'}]};
 if(p.endsWith('/commits/'+second))return {sha:second,parents:[{sha:head}],files:[{filename:'src/beta.ts',status:'modified'}]};
 if(p.includes('/runs?'))return {workflow_runs:[{id:remote===head?100:remote===repairHead?102:101,head_sha:remote,head_branch:branch,workflow_id:53,event:'push',run_attempt:1,status:'completed',conclusion:failed&&remote===head?'failure':'success'}]};
 if(p.includes('/pulls?'))return [];
 if(p.endsWith('/pulls'))return {number:42,state:'open',draft:true,head:{ref:branch,sha:remote,repo:{full_name:repo}},base:{ref:baseBranch,sha:base,repo:{full_name:repo}}};
 if(p.includes('/jobs?'))return {total_count:1,jobs:[{name:'custom-check',head_sha:remote,conclusion:'success'}]};
 throw Error('Unexpected '+p)};
 const r=createProjectRunner(root,{planner:{get:()=>state},projects:{get:()=>project},integrations:{get:()=>settings},gh,bridge:async d=>b.admin(d),interval:5,...extra});
 t.after(async()=>{await r.close();rmSync(root,{recursive:true,force:true})});
 async function until(fn){for(let i=0;i<200;i++){const x=await r.get(id);if(fn(x))return x;if(x?.phase==='BLOCKED')throw Error(x.message);await new Promise(r=>setTimeout(r,5))}throw Error('Timeout')}
 function activate(ticket){assert.throws(()=>b.sessionCall({action:'arm',code:ticket}));const {token}=b.sessionCall({action:'arm',code:ticket},2);const v=b.sessionCall({action:'poll',code:token},2);assert.equal(v.phase,'READY');assert.equal(b.claim(v.ticket,2).repository,repo);return token}
 return {r,b,calls,until,activate,setHead:v=>remote=v,head,second,repairHead,fail:()=>failed=true,invalid:()=>invalid=true};
}
test('parallel profile authorizes only exact ready sibling candidates through real runner and bridge',async t=>{
 const independent=structuredClone(proposal);independent.activities[1].dependencies=[];
 const reviewed={...state,plan:validatePlan(ctx,independent)};
 const h=harness(t,config,{planner:{get:()=>reviewed},projectProfiles:true,claudeLocal:{check:async()=>null},claudeDeadline:async()=>Date.now()+60000});
 const result=await h.r.start(project,config,{agent:'CLAUDE',localCd:false,integrationPr:false,maxAgents:3,parallel:true});
 assert.equal(result.runner.parallelRequired,true);assert.equal(result.runner.activityId,'alpha');
 const token=h.b.sessionCall({action:'arm',code:result.ticket},2).token,ready=h.b.sessionCall({action:'poll',code:token},2);
 const context=h.b.claim(ready.ticket,2);assert.equal(context.activityId,'alpha');assert.deepEqual(context.parallelActivities.map(a=>[a.id,a.paths]),[['beta',['src/beta.ts']]]);
 assert.equal(h.b.sessionCall({action:'poll',code:token},2).phase,'WAITING');await h.r.stopConfirmed(id);
});

test('v7 automatic next activity on arbitrary CI; human QA is separate evidence',async t=>{
 const h=harness(t);const start=await h.r.start(project,config);const token=h.activate(start.ticket);h.setHead(h.head);
 const next=await h.until(s=>s?.phase==='WAITING_COMMIT'&&s.activityId==='beta');assert.equal(next.history[0].commit,head);assert.equal(next.contextObservation.claimed,1);assert.ok(next.contextObservation.estimatedTokens>0);
 const ready=h.b.sessionCall({action:'poll',code:token},2);assert.equal(ready.activityId,'beta');assert.equal(h.b.claim(ready.ticket,2).base,head);h.setHead(h.second);
 const paused=await h.until(s=>s?.phase==='HUMAN_REQUIRED');assert.equal(paused.history.length,2);assert.equal(paused.next.id,'qa');
 const done=await h.r.resolveHuman(project,config,{proposalHash:state.plan.proposalHash,activityId:'qa',evidence:'Browser validation recorded'});
 assert.equal(done.phase,'PROJECT_COMPLETED');assert.equal(done.history.at(-1).conclusion,'human_accepted');assert.equal(h.calls.filter(a=>a.includes('POST')).length,1);
});
test('v7 lost component reconciles existing commit, does not emit a duplicate, reuses branch',async t=>{
 const h=harness(t),start=await h.r.start(project,config),token=h.activate(start.ticket);await h.r.stopConfirmed(id);h.setHead(head);
 const resume=await h.r.resume(project,config);assert.equal(resume.ticket,undefined);assert.equal(resume.runner.reconcileOnly,true);
 const next=await h.until(s=>s?.phase==='NEXT_READY');assert.equal(next.history.length,1);assert.equal(next.next.id,'beta');
 const started=await h.r.start(project,config);assert.equal(started.runner.activityBase,head);assert.ok(started.ticket);assert.equal(h.calls.filter(a=>a.includes('POST')).length,1);
});
test('v7 CI failure and scope violations stop without advancing',async t=>{
 const h=harness(t),start=await h.r.start(project,config);h.activate(start.ticket);h.fail();h.setHead(head);
 const failed=await h.until(s=>s?.phase==='CI_FAILED');assert.equal(failed.history.length,0);assert.equal(await h.r.getTicket(id),undefined);
 await assert.rejects(()=>h.r.resume(project,config));
});

test('v7 explicit CI repair uses the failed commit as parent and preserves original task scope',async t=>{
 const h=harness(t),start=await h.r.start(project,config);h.activate(start.ticket);h.fail();h.setHead(head);await h.until(s=>s?.phase==='CI_FAILED');
 const repair=await h.r.repair(project,config);assert.equal(repair.runner.activityBase,head);assert.equal(repair.runner.repairEvidence.runId,'100');assert.equal(repair.runner.activityId,'alpha');assert.equal(repair.runner.repairAttempts.length,1);
 h.activate(repair.ticket);h.setHead(h.repairHead);const next=await h.until(s=>s?.phase==='WAITING_COMMIT'&&s.activityId==='beta');
 assert.equal(next.history[0].commit,h.repairHead);assert.equal(next.history[0].repairOf.commit,head);assert.equal(h.calls.filter(a=>a.includes('POST')).length,1);
});
test('v7 rejects a commit outside the approved file list even if CI would pass',async t=>{
 const h=harness(t),start=await h.r.start(project,config);h.activate(start.ticket);h.invalid();h.setHead(head);
 await assert.rejects(()=>h.until(s=>s?.phase==='CI_FAILED'),/fuera del alcance/);
 assert.equal((await h.r.get(id)).phase,'BLOCKED');assert.equal((await h.r.get(id)).history.length,0);
});

test('context observation counts only claimed payloads; no duplicate charge and no secrets in status',async t=>{
 const h=harness(t),start=await h.r.start(project,config);const {token}=h.b.sessionCall({action:'arm',code:start.ticket},2);
 const ready=h.b.sessionCall({action:'poll',code:token},2);
 const status=()=>h.b.admin({action:'session-status',projectId:id}).contextObservation;
 assert.equal(status().requests,1);assert.equal(status().claimed,0);
 const payload=h.b.claim(ready.ticket,2);assert.equal(status().claimed,1);assert.equal(status().bytes,observePayload(payload).bytes);
 assert.throws(()=>h.b.claim(ready.ticket,2));assert.equal(status().claimed,1);
 assert.equal(status().estimatedTokens,Math.ceil(status().bytes/4));assert.equal(JSON.stringify(status()).includes(token),false);
 assert.equal(contextWarningThreshold('bad'),12000);assert.equal(contextWarningThreshold('1000'),1000);
 await h.r.stopConfirmed(id);
 const stopped=await h.r.get(id),handoff=buildHandoff({...stopped,ticket:start.ticket,token});
 assert.equal(handoff.branch,branch);assert.equal(handoff.lastVerifiedSha,base);assert.ok(!JSON.stringify(handoff).includes(start.ticket));assert.ok(!JSON.stringify(handoff).includes(token));assert.equal(buildHandoff({...stopped,phase:'WAITING_COMMIT'}),null);
});

test('generic activation acknowledgement is scoped to project and never reveals session credentials',async t=>{
 const h=harness(t),start=await h.r.start(project,config);
 const status=()=>h.b.admin({action:'session-status',projectId:id});
 assert.equal(status().phase,'NONE');assert.equal(status().authorizationPending,true);
 assert.throws(()=>h.b.sessionCall({action:'arm',code:'0'.repeat(64)},2));
 assert.equal(status().authorizationPending,true);
 assert.equal(h.b.admin({action:'session-status',projectId:'22345678-1234-1234-1234-123456789abc'}).authorizationPending,undefined);
 const {token}=h.b.sessionCall({action:'arm',code:start.ticket},2);
 assert.equal(status().phase,'ACTIVE');assert.equal(status().authorizationPending,false);
 assert.equal(JSON.stringify(status()).includes(token),false);assert.equal(JSON.stringify(status()).includes(start.ticket),false);
 await h.r.stopConfirmed(id);
 assert.equal(status().phase,'STOPPED');assert.equal(status().authorizationPending,false);
});

test('v7 schema 2 planning and execution require no conversation URL; optional links do not invalidate scope',async t=>{
 const {chat,...noChat}=config;
 const context=await buildContext(project,noChat,{generic:true,gh:async a=>a[1].includes('/git/trees/')?{tree:[{type:'blob',path:'src/alpha.ts'}]}:{sha:a[1].includes('pstack')?methodology.commit:base,commit:{tree:{sha:base}}}});
 assert.equal(context.schema,2);assert.equal(Object.hasOwn(context,'chatUrl'),false);
 const h=harness(t,noChat),start=await h.r.start(project,noChat);
 assert.equal(start.runner.phase,'WAITING_COMMIT');const token=h.activate(start.ticket);h.setHead(h.head);
 const next=await h.until(x=>x?.phase==='WAITING_COMMIT'&&x.activityId==='beta');assert.equal(next.history[0].commit,head);
 assert.equal(h.b.sessionCall({action:'poll',code:token},2).activityId,'beta');
 await h.r.stopConfirmed(id);
});

test('workspace view stays scoped to authorized session and shows verified progress and terminal QA',async t=>{
 const h=harness(t),start=await h.r.start(project,config);
 const {token,workspace,workspaceDetails}=h.b.sessionCall({action:'arm',code:start.ticket},2);
 assert.equal(workspaceDetails.projectId,id);assert.equal(workspaceDetails.activities.length,3);assert.deepEqual(workspaceDetails.activities[0].plan.paths,['src/alpha.ts']);assert.deepEqual(workspaceDetails.activities[1].plan.dependencies,['alpha']);assert.equal(workspaceDetails.activities[2].plan.mode,'EXTERNAL');
 assert.equal(JSON.stringify(workspaceDetails).includes(start.ticket),false);assert.equal(JSON.stringify(workspaceDetails).includes(token),false);
 assert.equal(h.b.admin({action:'workspace-details',details:workspaceDetails}).published,false);
 assert.equal(workspace.name,project.name);assert.equal(workspace.activities.length,3);assert.equal(workspace.activities[0].phase,'WAITING_COMMIT');
 assert.deepEqual(h.b.sessionCall({action:'poll',code:'0'.repeat(64)},2),{phase:'STOPPED'});
 assert.equal(h.b.admin({action:'workspace-view',view:{...workspace,projectId:'22345678-1234-1234-1234-123456789abc',branch:'experiment/project-22345678-1234-1234-1234-123456789abc'}}).published,false);
 const a=h.b.sessionCall({action:'poll',code:token},2);h.b.claim(a.ticket,2);h.setHead(h.head);
 await h.until(x=>x?.phase==='WAITING_COMMIT'&&x.activityId==='beta');
 // Publishing is asynchronous; wait for the actual authorized delivery without consuming twice.
 let ready;for(let i=0;i<100;i++){const v=h.b.sessionCall({action:'poll',code:token},2);if(v.phase==='READY'){ready=v;break}await new Promise(r=>setTimeout(r,5))}
 assert.equal(ready.workspaceDetails,undefined);
 assert.equal(ready.workspace.activities[0].phase,'VERIFIED');assert.equal(ready.workspace.activities[0].commit,head);
 h.b.claim(ready.ticket,2);h.setHead(h.second);await h.until(x=>x?.phase==='HUMAN_REQUIRED');
 let final;for(let i=0;i<100;i++){const v=h.b.sessionCall({action:'poll',code:token},2);if(v.phase==='STOPPED'){final=v;break}await new Promise(r=>setTimeout(r,5))}
 assert.equal(final.workspace.activities[1].phase,'VERIFIED');assert.equal(final.workspace.activities[2].phase,'HUMAN_REQUIRED');
 assert.deepEqual(h.b.sessionCall({action:'poll',code:token},2),{phase:'STOPPED'});
 assert.ok(!JSON.stringify(final.workspace).includes(token));
});

test('async general runner Stop invalidates a pending durable PREPARING write before branch creation',async t=>{
 const root=mkdtempSync(join(tmpdir(),'acc-stop-pending-'));let stored=null,release,entered;
 const gate=new Promise(r=>release=r),seen=new Promise(r=>entered=r);const calls=[];
 const storage={read:async()=>stored?structuredClone(stored):null,write:async(previous,next)=>{
  assert.deepEqual(stored,previous);
  if(next.phase==='PREPARING'){entered();await gate;}
  stored=structuredClone(next);return structuredClone(stored);
 }};
 const runner=createProjectRunner(root,{storage,planner:{get:async()=>state},projects:{get:async()=>project},integrations:{get:async()=>config},
  gh:async args=>{calls.push(args);return args[1].includes('/branches/')?{commit:{sha:base}}:{...workflow,state:'active'};},
  bridge:async d=>{calls.push(d);return {phase:'NONE'};}});
 t.after(async()=>{release();await runner.close();rmSync(root,{recursive:true,force:true});});
 const pending=runner.start(project,config);const rejected=assert.rejects(pending,/detenida/);
 await seen;
 const stop=runner.stopConfirmed(id);release();
 await rejected;assert.equal((await stop).phase,'STOPPED');
 assert.equal((await runner.get(id)).phase,'STOPPED');assert.equal(await runner.getTicket(id),undefined);
 assert.equal(calls.some(a=>Array.isArray(a)&&a.includes('POST')),false);
 assert.equal(calls.some(a=>a.action==='start'),false);
});

test('general shutdown drains a late MCP start response and revokes its ticket before completing',async t=>{
 const root=mkdtempSync(join(tmpdir(),'acc-drain-'));let release,entered,issued=false,closed=false;
 const gate=new Promise(r=>release=r),seen=new Promise(r=>entered=r);
 const calls=[];
 const bridge=async d=>{
  calls.push(d.action);
  if(d.action==='start'){entered();await gate;issued=true;return {ticket:'c'.repeat(64)};}
  if(d.action==='cancel')issued=false;
  return {phase:'NONE',cancelled:true};
 };
 const gh=async a=>{
  const p=a[1];
  if(p.endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:base}};
  if(p.includes('/branches/'))return {commit:{sha:base}};
  if(p.includes('/actions/workflows/'))return {path:workflow.path,state:'active'};
  throw Error('Unexpected fixture query');
 };
 const runner=createProjectRunner(root,{planner:{get:async()=>state},projects:{get:async()=>project},integrations:{get:async()=>config},gh,bridge,interval:600000});
 t.after(async()=>{release();await runner.close();rmSync(root,{recursive:true,force:true});});
 const started=runner.start(project,config),rejected=assert.rejects(started,/cancelada|detenida/);
 await seen;
 const closing=runner.close();assert.equal(runner.close(),closing);
 const observed=closing.then(()=>{closed=true;});
 await new Promise(r=>setImmediate(r));assert.equal(closed,false);
 release();await rejected;await observed;
 assert.equal(closed,true);assert.equal(issued,false);
 assert.equal(await runner.getTicket(id),undefined);
 assert.ok(['STOPPED','INTERRUPTED'].includes((await runner.get(id)).phase));
 assert.equal(calls.filter(x=>x==='start').length,1);
 assert.equal(calls.at(-1),'cancel');
});

test('Claude local verified SHA advances without querying GitHub Actions runs; human QA remains separate',async t=>{
 const h=harness(t,config,{claudeLocal:{check:async scope=>({...scope,source:'CLAUDE_LOCAL',profile:'npm-build-test',completedAt:Date.now(),attempts:1,tdd:'test-first-red',steps:['install','build','test'].map(name=>({name,exitCode:0,durationMs:5}))})}});
 const start=await h.r.start(project,config),token=h.activate(start.ticket);h.setHead(head);
 const next=await h.until(s=>s?.phase==='WAITING_COMMIT'&&s.activityId==='beta');
 assert.equal(next.history[0].runId,null);assert.equal(next.history[0].claudeLocal.commit,head);assert.equal(next.claudeLocalRequired,true);
 const offer=h.b.sessionCall({action:'poll',code:token},2);h.b.claim(offer.ticket,2);h.setHead(h.second);
 const paused=await h.until(s=>s?.phase==='HUMAN_REQUIRED');assert.equal(paused.history.length,2);assert.equal(paused.history[1].claudeLocal.commit,h.second);
 assert.equal(h.calls.filter(a=>a[1].includes('/runs?')||a[1].includes('/jobs?')).length,0);
});
test('Global Claude activities receive the exact authorized launch deadline, not ten minutes',async t=>{
 const expiry=Date.now()+2_400_000;
 const h=harness(t,config,{projectProfiles:true,claudeLocal:{check:async()=>null},claudeDeadline:async s=>{assert.equal(s.projectId,id);assert.equal(s.claudeLocalRequired,true);return expiry}});
 const start=await h.r.start(project,config,{agent:'CLAUDE',localCd:false,integrationPr:false});
 assert.equal(start.runner.expiresAt,expiry);
 const {token}=h.b.sessionCall({action:'arm',code:start.ticket},2);
 const offer=h.b.sessionCall({action:'poll',code:token},2);assert.equal(offer.expiresAt,expiry);
 const context=h.b.claim(offer.ticket,2);assert.equal(context.executionMode,'CLAUDE');assert.equal(context.expiresAt,expiry);
 const b=createActivityBridge();const desktop={...context};delete desktop.executionMode;
 assert.throws(()=>b.admin({action:'start',context:desktop}),/Invalid activity scope/);
 assert.throws(()=>b.admin({action:'start',context:{...context,expiresAt:Date.now()+3_100_000}}),/Invalid activity scope/);
});
test('Claude local mismatched proof blocks rather than accepting remote CI',async t=>{
 const h=harness(t,config,{claudeLocal:{check:async scope=>({...scope,commit:'f'.repeat(40),source:'CLAUDE_LOCAL',profile:'npm-build-test',completedAt:Date.now(),attempts:1,tdd:'test-first-red',steps:['install','build','test'].map(name=>({name,exitCode:0,durationMs:5}))})}});
 const start=await h.r.start(project,config);h.activate(start.ticket);h.setHead(head);
 await assert.rejects(()=>h.until(s=>s?.phase==='HUMAN_REQUIRED'),/Evidencia Claude local/);
 assert.equal((await h.r.get(id)).history.length,0);
});

test('Explicit draft PR integration waits for all verified agent activities and preserves external QA',async t=>{
 const h=harness(t,config,{integrationPr:true});const start=await h.r.start(project,config),token=h.activate(start.ticket);h.setHead(head);
 await h.until(s=>s?.phase==='WAITING_COMMIT'&&s.activityId==='beta');
 assert.equal(h.calls.filter(a=>a[1].includes('/pulls')).length,0);
 const offer=h.b.sessionCall({action:'poll',code:token},2);h.b.claim(offer.ticket,2);h.setHead(h.second);
 const paused=await h.until(s=>s?.phase==='HUMAN_REQUIRED');assert.equal(paused.integrationPr.number,42);assert.equal(paused.integrationPr.head,h.second);assert.equal(paused.integrationPr.draft,true);assert.equal(paused.next.id,'qa');
 assert.equal(h.calls.filter(a=>a[1].endsWith('/pulls')&&a.includes('POST')).length,1);
 assert.ok(!h.calls.some(a=>a[1].includes('/merge')));
});

test('Global runner selects verification policy from Play without enabling all gates indiscriminately',async t=>{const h=harness(t,config,{projectProfiles:true,integrationPr:true,claudeLocal:{check:async()=>{throw Error('Claude must not be called for Desktop')}},localCd:{cancel(){},check(){throw Error('CD not selected')}}});await assert.rejects(()=>h.r.start(project,config),/Perfil requerido/);const start=await h.r.start(project,config,{agent:'DESKTOP',localCd:false,integrationPr:false});h.activate(start.ticket);h.setHead(head);const next=await h.until(s=>s?.phase==='WAITING_COMMIT'&&s.activityId==='beta');assert.equal(next.history[0].runId,'100');assert.equal(next.claudeLocalRequired,undefined);assert.equal(next.localCdRequired,undefined);assert.equal(next.integrationPrRequired,undefined);});

test('PostgreSQL availability does not require migrations even on the final development activity',async t=>{
 const h=harness(t,config,{projectProfiles:true,claudeDeadline:async()=>Date.now()+60000,claudeLocal:{check:async scope=>({...scope,source:'CLAUDE_LOCAL',profile:'npm-build-test-unlocked',completedAt:Date.now(),attempts:1,tdd:'recovered-unverified',steps:['install','build','test'].map(name=>({name,exitCode:0,durationMs:5})),postgres:{schema:1,engine:'postgresql',migrationCount:0,migrationHash:'a'.repeat(64),seeded:false,developmentReady:true,validation:'isolated-database'}})}});
 const start=await h.r.start(project,config,{agent:'CLAUDE',localCd:false,integrationPr:false,postgres:true});assert.equal(start.runner.postgresRequired,true);
 const token=h.activate(start.ticket);h.setHead(head);
 const next=await h.until(s=>s?.phase==='WAITING_COMMIT'&&s.activityId==='beta');
 assert.equal(next.history[0].claudeLocal.postgres.migrationCount,0);
 const ready=h.b.sessionCall({action:'poll',code:token},2);assert.equal(ready.activityId,'beta');h.b.claim(ready.ticket,2);h.setHead(h.second);
 const paused=await h.until(s=>s?.phase==='HUMAN_REQUIRED');assert.equal(paused.history.length,2);assert.equal(paused.history[1].claudeLocal.postgres.migrationCount,0);
 const done=await h.r.resolveHuman(project,config,{proposalHash:state.plan.proposalHash,activityId:'qa',evidence:'Acceptance verified'});assert.equal(done.phase,'PROJECT_COMPLETED');
});

test('explicit mechanical activities verify the same SHA without artificial commits or shared evidence',async t=>{
 const marker='ACC_VERIFY_EXISTING: build,test';
 const imported=structuredClone(project),reviewedContext=structuredClone(ctx),reviewedProposal=structuredClone(proposal);
 for(const i of [0,1]){
  imported.activities[i].description=marker;reviewedContext.activities[i].description=marker;
  Object.assign(reviewedProposal.activities[i],{objective:marker,validation:marker,acceptance:['npm run build','npm test']});
 }
 const reviewed={...state,context:reviewedContext,plan:validatePlan(reviewedContext,reviewedProposal)},allowed=new Set(),queries=[];
 const h=harness(t,config,{projects:{get:()=>imported},planner:{get:()=>reviewed},projectProfiles:true,integrationPr:true,claudeDeadline:async()=>Date.now()+60000,claudeLocal:{check:async scope=>{
  queries.push(scope);if(!allowed.has(scope.activityId))return null;
  assert.equal(scope.verificationOnly,true);assert.equal(scope.commit,base);assert.equal(scope.base,base);
  return {...scope,source:'CLAUDE_LOCAL',profile:'npm-build-test',completedAt:Date.now(),attempts:0,tdd:'not-applicable',steps:['install','build','test'].map(name=>({name,exitCode:0,durationMs:1}))};
 }}});
 const start=await h.r.start(imported,config,{agent:'CLAUDE',localCd:false,integrationPr:true});const token=h.activate(start.ticket);allowed.add('alpha');
 const next=await h.until(s=>s?.phase==='WAITING_COMMIT'&&s.activityId==='beta');
 assert.equal(next.history[0].commit,base);assert.equal(next.history[0].claudeLocal.verificationOnly,true);
 const ready=h.b.sessionCall({action:'poll',code:token},2);assert.equal(ready.activityId,'beta');h.b.claim(ready.ticket,2);allowed.add('beta');
 const paused=await h.until(s=>s?.phase==='HUMAN_REQUIRED');assert.equal(paused.history.length,2);assert.equal(paused.history[1].claudeLocal.verificationOnly,true);assert.equal(paused.lastCommit,base);
 const done=await h.r.resolveHuman(imported,config,{proposalHash:reviewed.plan.proposalHash,activityId:'qa',evidence:'Reviewed'});assert.equal(done.phase,'PROJECT_COMPLETED');
 assert.ok(queries.some(x=>x.activityId==='alpha')&&queries.some(x=>x.activityId==='beta'));
 assert.equal(h.calls.filter(a=>a[1].includes('/commits/')||a[1].includes('/pulls')).length,0);
});
