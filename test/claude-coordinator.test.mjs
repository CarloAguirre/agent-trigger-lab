import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {createClaudeCoordinator} from '../apps/mcp/dist/modules/claude/coordinator.mjs';
import {createActivityBridge} from '../apps/mcp/dist/modules/execution/activity-bridge.mjs';
import {createLab} from '../apps/mcp/dist/main.mjs';
import {hash,methodology} from '@agent/contracts/planning';
const id='12345678-1234-1234-1234-123456789abc',launch='87654321-4321-4321-4321-cba987654321',key='a'.repeat(64),session='b'.repeat(64),repo='Example/sandbox',branch='experiment/project-'+id,base='c'.repeat(40);
const snapshot={schema:2,projectId:id,projectName:'Synthetic',edtSha:key,repository:{name:repo,branch:'main',sha:base,workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['src/a.ts','src/b.ts']},methodology,activities:[{id:'a',scope:'DEVELOPMENT'},{id:'b',scope:'DEVELOPMENT'}],assumptions:[],stages:[]};
const context={...snapshot,contextHash:hash(snapshot)},scope={files:['src/a.ts','src/b.ts'],directories:[],maxAgentActivities:2};
const proposal={contextHash:context.contextHash,activities:['a','b'].map((id,i)=>({id,mode:'AGENT',objective:'Work',dependencies:i?['a']:[],acceptance:['test'],validation:'npm test',blockers:[],principles:['prove-it-works'],paths:['src/'+id+'.ts']}))};
const proposalHash=hash(proposal);
function fixture(){
 const activity=createActivityBridge();let phase='WAITING_LINK',version=0,stops=0,links=0,submits=0,starts=0,claims=[];
 const expiresAt=Date.now()+60000;
 const status=()=>({launchId:launch,projectId:id,phase,version,expiresAt,proposalHash:phase==='LINKED'?null:proposalHash});
 function arm(i){const a=proposal.activities[i];return activity.admin({action:'start',context:{schema:2,projectId:id,edtSha:key,proposalHash,repository:repo,branch,base,baseBranch:'main',workflowId:5,activityId:a.id,wbs:a.id,activity:a,paths:a.paths,maxActivities:2,expiresAt}}).ticket}
 const client={async link(l,b){assert.equal(l,launch);assert.equal(b,key);links++;phase='LINKED';version++;return {status:status(),session}},async context(){return {context,scope}},async submit(l,s,p){assert.deepEqual(p,proposal);submits++;phase='PLAN_VALIDATED';version++;return status()},async start(){starts++;phase='RUNNING';version++;return {status:status(),ticket:arm(0),runnerPhase:'WAITING_COMMIT'}},async status(){return status()},async stop(){stops++;phase='STOPPED';version++;activity.admin({action:'session-stop',projectId:id});return status()}};
 const worker={async plan(){return proposal},async develop(c,signal,authorize){await authorize();claims.push(c.activityId);await delay(5);if(c.activityId==='a')arm(1);else activity.admin({action:'session-stop',projectId:id});return {commit:'d'.repeat(40),attempts:1,tdd:'test-first-red'}}};
 const coordinator=createClaudeCoordinator(client,activity,worker,{log:()=>{},pollMs:10});
 return {coordinator,activity,client,worker,counts:()=>({stops,links,submits,starts,claims})};
}
async function until(fn){for(let i=0;i<200&&!fn();i++)await delay(10);assert.ok(fn(),'condition not reached')}
test('Local Claude host uses actual activity bridge for two sequential tasks and a single planning grant',async()=>{
 const f=fixture();
 assert.deepEqual(f.coordinator.start({launchId:launch,bootstrap:key}),{accepted:true});
 assert.throws(()=>f.coordinator.start({launchId:launch,bootstrap:key}));
 await until(()=>!f.coordinator.busy());
 assert.deepEqual(f.counts(),{stops:1,links:1,submits:1,starts:1,claims:['a','b']});
});
test('Heartbeat does not dispatch next work and revoked local session cannot be revived',()=>{
 const f=fixture(),a=f.activity;
 const ticket=a.admin({action:'start',context:{schema:2,projectId:id,edtSha:key,proposalHash,repository:repo,branch,base,activityId:'a',wbs:'a',activity:proposal.activities[0],paths:['src/a.ts'],maxActivities:2,expiresAt:Date.now()+60000}}).ticket;
 const token=a.sessionCall({action:'arm',code:ticket},2).token;
 assert.equal(a.heartbeat(token,2),true);assert.equal(a.admin({action:'session-status',projectId:id}).delivered,0);
 a.admin({action:'session-stop',projectId:id});assert.equal(a.heartbeat(token,2),false);
});
test('Claude runtime model-facing MCP exposes only Pstack, admin requires private loopback credential',async t=>{
 const {mcp,admin}=createLab({unifiedLink:{async link(){throw Error('Not used')},async start(){throw Error('Not used')},async stop(){throw Error('Not used')}},unifiedExecution:true,claudeWorkspace:process.cwd(),claudeBridgeKey:key,log:()=>{}});
 for(const server of [mcp,admin]){await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))}
 const rpc=async(method,params={})=>(await (await fetch('http://127.0.0.1:'+mcp.address().port+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json());
 assert.deepEqual((await rpc('tools/list')).result.tools.map(t=>t.name).sort(),['get_pstack_catalog_v83','get_pstack_document_v83']);
 assert.ok((await rpc('tools/call',{name:'open_project_workspace_v81',arguments:{launchId:launch,bootstrap:key}})).error);
 const request=(authorization,origin)=>fetch('http://127.0.0.1:'+admin.address().port+'/claude-v83',{method:'POST',headers:{'Content-Type':'application/json',...(authorization?{Authorization:authorization}:{}),...(origin?{Origin:origin}:{})},body:JSON.stringify({action:'stop'})});
 assert.equal((await request()).status,403);assert.equal((await request('Bearer '+key,'http://127.0.0.1:5173')).status,403);assert.deepEqual(await (await request('Bearer '+key)).json(),{stopped:true});
});

test('Global MCP serves Desktop and isolated Claude Pstack catalog concurrently',async t=>{const {mcp}=createLab({unifiedLink:{async link(){throw Error('unused')},async start(){throw Error('unused')},async stop(){throw Error('unused')}},unifiedExecution:true,globalMode:true,claudeBridgeKey:key,log:()=>{}});await new Promise(r=>mcp.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mcp.close(r)));const rpc=async(path,method,params={})=>(await(await fetch('http://127.0.0.1:'+mcp.address().port+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json());assert.ok((await rpc('/mcp','tools/list')).result.tools.some(x=>x.name==='open_project_workspace_v81'));assert.deepEqual((await rpc('/pstack','tools/list')).result.tools.map(x=>x.name).sort(),['get_pstack_catalog_v83','get_pstack_document_v83']);assert.ok((await rpc('/pstack','tools/call',{name:'open_project_workspace_v81',arguments:{launchId:launch,bootstrap:key}})).error);});

test('Human blocker at initial runner start releases the Claude launch without claiming or editing',async()=>{const f=fixture(),logs=[];const original=f.client.start;f.client.start=async()=>{const s=await original();return {...s,ticket:null,runnerPhase:'HUMAN_REQUIRED'}};const c=createClaudeCoordinator(f.client,f.activity,f.worker,{log:m=>logs.push(m),pollMs:10});c.start({launchId:launch,bootstrap:key});await until(()=>!c.busy());assert.equal(f.counts().stops,1);assert.deepEqual(f.counts().claims,[]);assert.ok(logs.some(l=>l.includes('did not issue an activity')));});

test('Coordinator progress is scoped to launch and never exposed by model MCP',async()=>{const f=fixture();f.coordinator.start({launchId:launch,bootstrap:key});await until(()=>!f.coordinator.busy());const batch=f.coordinator.progress(launch,0);assert.ok(batch.events.some(e=>e.message.includes('Plan validado')));assert.ok(batch.events.some(e=>e.message.includes('Commit')));assert.deepEqual(f.coordinator.progress('wrong',0),{events:[],cursor:0});assert.deepEqual(f.coordinator.progress(launch,batch.cursor),{events:[],cursor:batch.cursor});assert.ok(!JSON.stringify(batch).includes(key));});
