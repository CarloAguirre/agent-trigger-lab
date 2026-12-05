import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRunner,verifyContracts,selectActivity} from '../apps/api/src/runner-v68.mjs';
import {createActivityBridge} from '../apps/mcp/src/activity-bridge.mjs';
import {PILOT_SHA,PILOT_EDT} from '../apps/mcp/src/planning-bridge.mjs';
import {validatePlan,methodology} from '../apps/api/src/planner.mjs';
const id='12345678-1234-1234-1234-123456789abc',branch='experiment/taskflow-'+id,head='b'.repeat(40),file='packages/contracts/src/index.ts',blob='c'.repeat(40);
const source="export interface HealthResponse {status:'ok'}\nexport interface Task {id:string;title:string;completed:boolean}\n/** title after trim, max 120 */\nexport interface CreateTaskDto {title:string}";
const project={id,source:{sha256:PILOT_EDT},activities:Array.from({length:6},(_,i)=>({id:'row'+i,wbs:i===0?'T01.001':'T02.00'+i,title:'Activity '+i,description:'Synthetic',scope:i===5?'EXTERNAL':'DEVELOPMENT'}))};
const config={github:{repository:'CarloAguirre/agent_test_app',branch:'main',baseSha:PILOT_SHA,permissions:{push:true},workflow:{id:1,path:'.github/workflows/ci.yml'}},pstack:{repository:methodology.repository,ref:methodology.commit},chat:{url:'https://chatgpt.com/c/fixture'}};
const context={projectId:id,edtSha:PILOT_EDT,repository:{name:config.github.repository,branch:'main',sha:PILOT_SHA,workflow:config.github.workflow},methodology,contextHash:'a'.repeat(64),activities:project.activities};
const proposal={contextHash:context.contextHash,activities:project.activities.map((a,i)=>({id:a.id,mode:i===5?'EXTERNAL':'AGENT',objective:'Contracts',dependencies:i?['row'+(i-1)]:[],acceptance:['Expected behavior'],validation:'CI',blockers:[],principles:['prove-it-works']}))};
const state={phase:'AWAITING_REVIEW',context,plan:validatePlan(context,proposal),pstackRef:config.pstack.ref,chatUrl:config.chat.url};
test('v6.8 checks contract AST, rejects additional code, optional or changed fields, missing documented rule',()=>{
 assert.equal(verifyContracts(source),true);
 for(const text of [source+'\nconsole.log(1)',source.replace('completed:boolean','completed?:boolean'),source.replace("status:'ok'","status:string"),source.replace('max 120','max 200'),source.replace('id:string','id:number')])assert.equal(verifyContracts(text),false);
 assert.equal(selectActivity(project,config,state).id,'row0');
 assert.throws(()=>selectActivity(project,{...config,github:{...config.github,baseSha:head}},state));
});
function harness(t,{failure=false,wrongPath=false,wrongRun=false}={}){
 const root=mkdtempSync(join(tmpdir(),'runner-v68-'));const calls=[];let remote=PILOT_SHA;
 const bridge=createActivityBridge();const gh=async a=>{calls.push(a);const p=a[1];
 if(p.endsWith('/branches/main'))return {commit:{sha:PILOT_SHA}};
 if(p.endsWith('/actions/workflows/1'))return {state:'active',path:'.github/workflows/ci.yml'};
 if(p.endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:PILOT_SHA}};
 if(p.includes('/branches/'))return {commit:{sha:remote}};
 if(p.endsWith('/commits/'+head))return {sha:head,parents:[{sha:PILOT_SHA}],files:[{filename:wrongPath?'README.md':file,status:'modified',sha:blob}]};
 if(p.includes('/contents/'))return {encoding:'base64',content:Buffer.from(source).toString('base64'),sha:blob};
 if(p.includes('/runs?'))return {workflow_runs:[{id:123,head_sha:head,head_branch:branch,workflow_id:1,event:'push',run_attempt:wrongRun?2:1,status:'completed',conclusion:failure?'failure':'success'}]};
 if(p.includes('/jobs?'))return {jobs:[{head_sha:head,conclusion:'success',name:'validate',steps:['Install','Build workspaces','Test'].map(name=>({name,conclusion:'success'}))}]};
 throw Error('Unexpected path '+p)};
 const r=createRunner(root,{planner:{get:()=>state},projects:{get:()=>project},integrations:{get:()=>config},gh,bridge:async d=>bridge.admin(d),interval:5});
 t.after(async()=>{await r.close();rmSync(root,{recursive:true,force:true})});
 return {r,calls,bridge,push:()=>remote=head};
}
async function terminal(r){for(let n=0;n<100;n++){const s=await r.get(id);if(s&&!['WAITING_COMMIT','WAITING_CI','PREPARING'].includes(s.phase))return s;await new Promise(x=>setTimeout(x,10))}throw Error('Runner did not terminate')}
test('v6.8 creates one scoped branch, claims context once and observes matched commit and CI',async t=>{
 const h=harness(t),start=await h.r.start(project,config);
 assert.equal(start.runner.phase,'WAITING_COMMIT');assert.equal(h.bridge.claim(start.ticket).branch,branch);assert.throws(()=>h.bridge.claim(start.ticket));assert.equal((await h.r.get(id)).ticket,undefined);
 h.push();const done=await terminal(h.r);assert.equal(done.phase,'COMPLETED');assert.equal(done.commit,head);assert.equal(done.runId,'123');assert.equal(done.contractVerified,true);assert.equal(h.calls.filter(a=>a.includes('POST')).length,1);await assert.rejects(()=>h.r.start(project,config));
});
test('v6.8 blocks unexpected paths and reruns; CI failure does not trigger another commit',async t=>{
 for(const [options,phase] of [[{wrongPath:true},'BLOCKED'],[{wrongRun:true},'BLOCKED'],[{failure:true},'CI_FAILED']]){const h=harness(t,options);await h.r.start(project,config);h.push();assert.equal((await terminal(h.r)).phase,phase);assert.equal(h.calls.filter(a=>a.includes('POST')).length,1)}
});
test('v6.8 stop cancels observation and invalidates unused ticket',async t=>{
 const h=harness(t),start=await h.r.start(project,config);assert.equal((await h.r.stop(id)).phase,'STOPPED');assert.throws(()=>h.bridge.claim(start.ticket));h.push();await new Promise(r=>setTimeout(r,20));assert.equal((await h.r.get(id)).phase,'STOPPED');
});

test('async pilot Stop fences a pending initial persistence write before branch publication',async t=>{
 const root=mkdtempSync(join(tmpdir(),'pilot-stop-pending-'));let stored=null,release,entered;
 const gate=new Promise(r=>release=r),seen=new Promise(r=>entered=r),calls=[];
 const storage={read:async()=>stored?structuredClone(stored):null,write:async(previous,next)=>{
  assert.deepEqual(stored,previous);
  if(next.phase==='PREPARING'){entered();await gate;}
  stored=structuredClone(next);return structuredClone(stored);
 }};
 const r=createRunner(root,{storage,planner:{get:async()=>state},projects:{get:async()=>project},integrations:{get:async()=>config},
  gh:async args=>{calls.push(args);return args[1].endsWith('/branches/main')?{commit:{sha:PILOT_SHA}}:{path:'.github/workflows/ci.yml',state:'active'};},
  bridge:async d=>{calls.push(d);return {phase:'NONE'};}});
 t.after(async()=>{release();await r.close();rmSync(root,{recursive:true,force:true});});
 const pending=r.start(project,config),rejected=assert.rejects(pending,/detenida/);
 await seen;const stop=r.stopConfirmed(id);release();
 await rejected;assert.equal((await stop).phase,'STOPPED');assert.equal((await r.get(id)).phase,'STOPPED');assert.equal(await r.getTicket(id),undefined);
 assert.equal(calls.some(a=>Array.isArray(a)&&a.includes('POST')),false);assert.equal(calls.some(a=>a.action==='start'),false);
});

test('pilot shutdown drains a late MCP start response and revokes its ticket before completing',async t=>{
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
  if(p.endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:PILOT_SHA}};
  if(p.includes('/branches/'))return {commit:{sha:PILOT_SHA}};
  if(p.includes('/actions/workflows/'))return {path:'.github/workflows/ci.yml',state:'active'};
  throw Error('Unexpected fixture query');
 };
 const runner=createRunner(root,{planner:{get:async()=>state},projects:{get:async()=>project},integrations:{get:async()=>config},gh,bridge,interval:600000});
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
