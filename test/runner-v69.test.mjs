import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRunner,verifyContracts,selectActivity} from '../apps/api/src/runner-v68.mjs';
import {createActivityBridge} from '../apps/mcp/src/activity-bridge.mjs';
import {PILOT_SHA,PILOT_EDT} from '../apps/mcp/src/planning-bridge.mjs';
import {validatePlan,methodology} from '../apps/api/src/planner.mjs';
for(const target of ['CarloAguirre/agent_test_app','CarloAguirre/agent_lab_test']){
 const baseSha=target.endsWith('/agent_lab_test')?'61a59b0ea802ff4c32cb7b5fc4943f79ae68d3ab':PILOT_SHA;
const id='12345678-1234-1234-1234-123456789abc',branch='experiment/taskflow-'+id,head='b'.repeat(40),file='packages/contracts/src/index.ts',blob='c'.repeat(40);
const source="export interface HealthResponse {status:'ok'}\nexport interface Task {id:string;title:string;completed:boolean}\n/** title after trim, max 120 */\nexport interface CreateTaskDto {title:string}";
const project={id,source:{sha256:PILOT_EDT},activities:Array.from({length:6},(_,i)=>({id:'row'+i,wbs:i===0?'T01.001':'T02.00'+i,title:'Activity '+i,description:'Synthetic',scope:i===5?'EXTERNAL':'DEVELOPMENT'}))};
const config={github:{repository:target,branch:'main',baseSha,permissions:{push:true},workflow:{id:1,path:'.github/workflows/ci.yml'}},pstack:{repository:methodology.repository,ref:methodology.commit},chat:{url:'https://chatgpt.com/c/fixture'}};
const context={projectId:id,edtSha:PILOT_EDT,repository:{name:config.github.repository,branch:'main',sha:baseSha,workflow:config.github.workflow},methodology,contextHash:'a'.repeat(64),activities:project.activities};
const proposal={contextHash:context.contextHash,activities:project.activities.map((a,i)=>({id:a.id,mode:i===5?'EXTERNAL':'AGENT',objective:'Contracts',dependencies:i?['row'+(i-1)]:[],acceptance:['Expected behavior'],validation:'CI',blockers:[],principles:['prove-it-works']}))};
const state={phase:'AWAITING_REVIEW',context,plan:validatePlan(context,proposal),pstackRef:config.pstack.ref,chatUrl:config.chat.url};

test('v6.10.1 sequential runner isolates '+target+' and halts at human QA',async t=>{
 const root=mkdtempSync(join(tmpdir(),'runner-v69-'));
 const second='d'.repeat(40),calls=[];let remote=baseSha;
 const p={...project,activities:project.activities.map((a,i)=>({...a,wbs:i===0?'T01.001':i===1?'T02.001':'T03.002',scope:i>=2?'EXTERNAL':'DEVELOPMENT'}))};
 const ctx={...context,activities:p.activities};const q={...proposal,activities:proposal.activities.map((a,i)=>({...a,mode:i>=2?'EXTERNAL':'AGENT'}))};
 const plan={...state,context:ctx,plan:validatePlan(ctx,q)};
 const b=createActivityBridge();
 const run=(h,id)=>({id,head_sha:h,head_branch:branch,workflow_id:1,event:'push',run_attempt:1,status:'completed',conclusion:'success'});
 const gh=async a=>{calls.push(a);const x=a[1];assert.ok(x.startsWith('repos/'+target+'/'));
 if(x.endsWith('/branches/main'))return {commit:{sha:baseSha}};
 if(x.endsWith('/actions/workflows/1'))return {state:'active',path:'.github/workflows/ci.yml'};
 if(x.endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:baseSha}};
 if(x.includes('/branches/'))return {commit:{sha:remote}};
 if(x.endsWith('/commits/'+head))return {sha:head,parents:[{sha:baseSha}],files:[{filename:file,status:'modified',sha:blob}]};
 if(x.endsWith('/commits/'+second))return {sha:second,parents:[{sha:head}],files:[{filename:'apps/api/src/app.ts',status:'modified'},{filename:'apps/api/test/tasks-create.test.mjs',status:'added'}]};
 if(x.includes('/contents/'))return {encoding:'base64',content:Buffer.from(source).toString('base64'),sha:blob};
 if(x.includes('/runs?'))return {workflow_runs:[run(remote,remote===head?123:124)]};
 if(x.endsWith('/actions/runs/123'))return run(head,123);
 if(x.includes('/jobs?'))return {jobs:[{head_sha:remote,conclusion:'success',name:'validate',steps:['Install','Build workspaces','Test'].map(name=>({name,conclusion:'success'}))}]};
 throw Error('Unexpected '+x)};
 const r=createRunner(root,{planner:{get:()=>plan},projects:{get:()=>p},integrations:{get:()=>config},gh,bridge:async d=>b.admin(d),interval:5,sequence:true});
 t.after(async()=>{await r.close();rmSync(root,{recursive:true,force:true})});
 async function until(predicate){for(let i=0;i<200;i++){const x=await r.get(id);if(predicate(x))return x;if(['BLOCKED','CI_FAILED'].includes(x?.phase))throw Error(x.message);await new Promise(r=>setTimeout(r,5))}throw Error('Timeout')}
 const start=await r.start(p,config);assert.equal(b.claim(start.ticket).repository,target);remote=head;
 const next=await until(s=>s?.phase==='WAITING_COMMIT'&&s.wbs==='T02.001');
 assert.equal(next.history[0].commit,head);assert.equal(next.activityBase,head);assert.equal(b.claim(await r.getTicket(id)).base,head);
 remote=second;const done=await until(s=>s?.phase==='HUMAN_REQUIRED');
 assert.equal(done.history.length,2);assert.equal(done.next.wbs,'T03.002');assert.equal(await r.getTicket(id),undefined);
 assert.equal(calls.filter(a=>a.includes('POST')).length,1);await assert.rejects(()=>r.start(p,config));
});

test('v6.10.2 resumes the untouched first activity in '+target+' without creating another branch',async t=>{
 const root=mkdtempSync(join(tmpdir(),'runner-v6102-')),calls=[],bridge=createActivityBridge();
 let remote=baseSha;
 const gh=async a=>{calls.push(a);assert.ok(a[1].startsWith('repos/'+target+'/'));if(a[1].endsWith('/actions/workflows/1'))return {path:'.github/workflows/ci.yml',state:'active'};if(a[1].endsWith('/git/refs'))return {ref:'refs/heads/'+branch,object:{sha:baseSha}};if(a[1].endsWith('/branches/main'))return {commit:{sha:baseSha}};if(a[1].includes('/branches/'))return {commit:{sha:remote}};throw Error('Unexpected '+a[1])};
 const r=createRunner(root,{planner:{get:()=>state},projects:{get:()=>project},integrations:{get:()=>config},gh,bridge:async d=>bridge.admin(d),interval:600000,sequence:true});
 t.after(async()=>{await r.close();rmSync(root,{recursive:true,force:true})});
 const first=await r.start(project,config);assert.equal(bridge.claim(first.ticket).repository,target);await r.stopConfirmed(id);
 remote='f'.repeat(40);await assert.rejects(()=>r.resume(project,config),/Rama o CI cambió/);
 remote=baseSha;const retry=await r.resume(project,config);
 assert.equal(retry.runner.wbs,'T01.001');assert.equal(retry.runner.branch,branch);assert.equal(retry.runner.phase,'WAITING_COMMIT');assert.notEqual(first.ticket,retry.ticket);assert.equal(bridge.claim(retry.ticket).repository,target);assert.equal(calls.filter(a=>a.includes('POST')).length,1);
});

}
