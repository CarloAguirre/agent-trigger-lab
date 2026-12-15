import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyUnifiedRuntime} from '../scripts/verify-unified-runtime.mjs';
import {createLab} from '../apps/mcp/dist/main.mjs';
import {createUnifiedWorkspaceTools,unifiedWorkspaceUri,unifiedExecutionUri} from '../apps/mcp/dist/modules/workspace/unified-tools.mjs';
const id='12345678-1234-1234-1234-123456789abc',bootstrap='a'.repeat(64),session='b'.repeat(64);
const status={launchId:id,projectId:id,phase:'LINKED',version:1,expiresAt:Date.now()+60000,proposalHash:null};
test('Opt-in v8.1 MCP tool opens resource with read-only app capability and no model-visible backend session',async t=>{
 let linked=false,revoked=false;
 const client={async link(l,b){assert.equal(l,id);assert.equal(b,bootstrap);if(linked)throw Error('Consumed');linked=true;return {status,session}},async status(l,s){assert.equal(l,id);assert.equal(s,session);if(revoked)throw Error('Revoked');return status}};
 const {mcp}=createLab({unifiedLink:client,log:()=>{}});
 await new Promise(r=>mcp.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mcp.close(r)));
 const rpc=async(method,params={})=>(await (await fetch('http://127.0.0.1:'+mcp.address().port+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json());
 const call=async(name,args)=>(await rpc('tools/call',{name,arguments:args})).result;
 const list=(await rpc('tools/list')).result.tools;assert.equal(list.length,29);assert.ok(!list.some(t=>t.name==='resume_unified_execution_v81'));
 const opener=list.find(t=>t.name==='open_project_workspace_v81');assert.equal(opener._meta.ui.resourceUri,unifiedWorkspaceUri);
 assert.deepEqual(list.find(t=>t.name==='get_unified_workspace_status_v81')._meta.ui.visibility,['app']);
 assert.equal((await rpc('resources/list')).result.resources.length,11);
 const html=(await rpc('resources/read',{uri:unifiedWorkspaceUri})).result.contents[0].text;
 assert.match(html,/Preparando entorno de trabajo/);assert.doesNotMatch(html,/ui\/message|<input|sessionDigest/);
 const opened=await call(opener.name,{launchId:id,bootstrap});
 const {viewKey}=opened._meta.unifiedView;assert.match(viewKey,/^[a-f0-9]{64}$/);assert.notEqual(viewKey,session);
 const {planningKey,...openedStatus}=opened.structuredContent;assert.match(planningKey,/^[a-f0-9]{64}$/);assert.notEqual(planningKey,viewKey);assert.deepEqual(openedStatus,status);
 for(const value of [session,bootstrap,viewKey])assert.ok(!JSON.stringify({content:opened.content,structuredContent:opened.structuredContent}).includes(value));
 assert.ok(!JSON.stringify(opened).includes(session));
 assert.equal((await call(opener.name,{launchId:id,bootstrap})).isError,true);
 assert.equal((await call('get_unified_workspace_status_v81',{launchId:id,viewKey:session})).isError,true);
 assert.deepEqual((await call('get_unified_workspace_status_v81',{launchId:id,viewKey})).structuredContent,status);
 revoked=true;assert.equal((await call('get_unified_workspace_status_v81',{launchId:id,viewKey})).isError,true);
});
test('Workspace link rejects concurrent bootstrap and does not accept regressed backend status',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r);
 const client={async link(){return pending},async status(){return {...status,version:0}}};
 const tools=createUnifiedWorkspaceTools(client);
 const first=tools.call('open_project_workspace_v81',{launchId:id,bootstrap});
 assert.equal((await tools.call('open_project_workspace_v81',{launchId:id,bootstrap})).result.isError,true);
 resolve({status,session});const key=(await first).result._meta.unifiedView.viewKey;
 const args={launchId:id,viewKey:key};
 assert.equal((await tools.call('get_unified_workspace_status_v81',args)).result.isError,true);
 assert.equal((await tools.call('get_unified_workspace_status_v81',args)).result.isError,true);
});

test('Model planning capability is separate from view capability and permits only one context and one proposal',async()=>{
 const {hash,methodology}=await import('@agent/contracts/planning');
 const snapshot={schema:2,projectId:id,projectName:'Synthetic',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['src/a.ts']},methodology,activities:[{id:'a',scope:'DEVELOPMENT'}],assumptions:[],stages:[]};
 const context={...snapshot,contextHash:hash(snapshot)},scope={files:[],directories:['src'],maxAgentActivities:1};
 let reads=0,submits=0;
 const proposal={contextHash:context.contextHash,activities:[{id:'a',mode:'AGENT',objective:'Work',dependencies:[],acceptance:['CI'],validation:'CI',blockers:[],principles:['prove-it-works'],paths:['src/a.ts']}]};
 const client={async link(){return {status,session}},async status(){return status},async context(l,s){assert.equal(l,id);assert.equal(s,session);reads++;return {context,scope}},async submit(l,s,p){assert.equal(l,id);assert.equal(s,session);assert.deepEqual(p,proposal);submits++;return {...status,phase:'PLAN_VALIDATED',version:2,proposalHash:hash(p)}}};
 const tool=createUnifiedWorkspaceTools(client),open=(await tool.call('open_project_workspace_v81',{launchId:id,bootstrap})).result;
 const {planningKey}=open.structuredContent,{viewKey}=open._meta.unifiedView;
 const call=async(name,args)=>(await tool.call(name,args)).result;
 const args={launchId:id,planningKey};
 assert.equal((await call('submit_unified_plan_v81',{...args,proposal})).isError,true);
 assert.equal((await call('get_unified_plan_context_v81',{launchId:id,planningKey:viewKey})).isError,true);
 assert.equal((await call('get_unified_workspace_status_v81',{launchId:id,viewKey:planningKey})).isError,true);
 const received=await call('get_unified_plan_context_v81',args);
 assert.deepEqual(received.structuredContent,{context,scope});assert.match(received.content[0].text,/context\.repository/);assert.match(received.content[0].text,/discrepancia por sí sola no constituye un blocker/);assert.match(received.content[0].text,/impedimentos técnicos reales/);
 assert.equal((await call('get_unified_plan_context_v81',args)).isError,true);
 const results=await Promise.all([call('submit_unified_plan_v81',{...args,proposal}),call('submit_unified_plan_v81',{...args,proposal})]);
 assert.equal(results.filter(r=>r.structuredContent?.phase==='PLAN_VALIDATED').length,1);
 assert.equal(reads,1);assert.equal(submits,1);
 assert.equal((await call('submit_unified_plan_v81',{...args,proposal})).isError,true);
});

test('TaskFlow QA classification is prevalidated, permits one correction only, and never retries ambiguous writes',async()=>{
 const {hash,methodology}=await import('@agent/contracts/planning');
 const snapshot={schema:2,projectId:id,projectName:'TaskFlow',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['src/a.ts']},methodology,activities:[{id:'dev-id',wbs:'T01.001',scope:'DEVELOPMENT'},{id:'qa-id',wbs:'T03.002',scope:'EXTERNAL'}],assumptions:[],stages:[]};
 const context={...snapshot,contextHash:hash(snapshot)},scope={files:[],directories:['src'],maxAgentActivities:1};
 const good={contextHash:context.contextHash,activities:[{id:'dev-id',mode:'AGENT',objective:'Work',dependencies:[],acceptance:['CI'],validation:'CI',blockers:[],principles:['prove-it-works'],paths:['src/a.ts']},{id:'qa-id',mode:'EXTERNAL',objective:'Human browser acceptance',dependencies:['dev-id'],acceptance:['Human confirms browser behavior'],validation:'Human acceptance',blockers:[],principles:['prove-it-works'],paths:[]}]};
 const bad=structuredClone(good);bad.activities[1].mode='HUMAN';
 let writes=0,failWrite=false;
 const client={async link(){return {status,session}},async status(){return status},async context(){return {context,scope}},async submit(l,s,p){writes++;assert.deepEqual(p,good);if(failWrite)throw Error('private transport detail');return {...status,phase:'PLAN_VALIDATED',version:2,proposalHash:hash(p)}}};
 async function start(){const t=createUnifiedWorkspaceTools(client),o=(await t.call('open_project_workspace_v81',{launchId:id,bootstrap})).result;
 const args={launchId:id,planningKey:o.structuredContent.planningKey};
 const read=(await t.call('get_unified_plan_context_v81',args)).result;assert.match(read.content[0].text,/scope EXTERNAL usa exclusivamente mode EXTERNAL/);
 return async proposal=>(await t.call('submit_unified_plan_v81',{...args,proposal})).result;}
 let submit=await start();
 assert.match((await submit(bad)).content[0].text,/PREVALIDATION_REJECTED: Clasificación incompatible/);assert.equal(writes,0);
 assert.equal((await submit(good)).structuredContent.phase,'PLAN_VALIDATED');assert.equal(writes,1);
 assert.equal((await submit(good)).isError,true);
 submit=await start();
 assert.match((await submit(bad)).content[0].text,/PREVALIDATION_REJECTED/);
 assert.match((await submit(bad)).content[0].text,/PREVALIDATION_LIMIT/);assert.equal((await submit(good)).isError,true);assert.equal(writes,1);
 submit=await start();failWrite=true;
 const ambiguous=await submit(good);assert.match(ambiguous.content[0].text,/Resultado de planificación no confirmado/);assert.doesNotMatch(JSON.stringify(ambiguous),/private transport detail/);
 assert.equal((await submit(good)).isError,true);assert.equal(writes,2);
});

test('Execution and preview use different immutable resource identities and matching catalog metadata',async t=>{
 const {mcp}=createLab({unifiedLink:{},unifiedExecution:true,log:()=>{}});
 await new Promise(r=>mcp.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mcp.close(r)));
 const rpc=async(method,params={})=>(await (await fetch('http://127.0.0.1:'+mcp.address().port+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json());
 assert.notEqual(unifiedExecutionUri,unifiedWorkspaceUri);
 const opener=(await rpc('tools/list')).result.tools.find(t=>t.name==='open_project_workspace_v81');
 assert.equal(opener._meta.ui.resourceUri,unifiedExecutionUri);assert.equal(opener._meta['openai/outputTemplate'],unifiedExecutionUri);
 assert.equal(opener._meta['openai/ui']?.entrypoints,undefined);
 const resume=(await rpc('tools/list')).result.tools.find(t=>t.name==='resume_unified_execution_v81');
 assert.equal(resume._meta.ui.resourceUri,unifiedExecutionUri);assert.equal(resume._meta['openai/ui']?.entrypoints,undefined);assert.equal(resume.annotations.readOnlyHint,false);assert.equal(resume.annotations.openWorldHint,true);
 const start=(await rpc('tools/list')).result.tools.find(t=>t.name==='start_unified_execution_v81');
 assert.deepEqual(Object.keys(start.inputSchema.properties).sort(),['launchId','planningKey']);
 assert.deepEqual(Object.keys(resume.inputSchema.properties).sort(),['bootstrap','launchId']);
 const resources=(await rpc('resources/list')).result.resources;
 assert.ok(resources.some(x=>x.uri===unifiedExecutionUri));assert.ok(!resources.some(x=>x.uri===unifiedWorkspaceUri));
 const resource=(await rpc('resources/read',{uri:unifiedExecutionUri})).result.contents[0];assert.equal(resource.uri,unifiedExecutionUri);assert.match(resource.text,/stop_unified_execution_v81/);assert.match(resource.text,/id="roadmap"/);
 assert.equal(unifiedExecutionUri,'ui://widget/agent-control-execution-v81-r9-inline.html');
 assert.deepEqual(resource._meta['openai/ui'],{availableDisplayModes:['inline'],preferredDisplayMode:'inline'});
 await verifyUnifiedRuntime(async(method,params)=>(await rpc(method,params)).result);
 await assert.rejects(()=>verifyUnifiedRuntime(async(method,params)=>{const r=(await rpc(method,params)).result;if(method==='resources/read')r.contents[0].text=r.contents[0].text.replace('Ejecución en conversación · v8.2 · r9','stale');return r}),/Incompatible execution resource/);
 await assert.rejects(()=>verifyUnifiedRuntime(async(method,params)=>{const r=(await rpc(method,params)).result;if(method==='tools/list')r.tools.find(t=>t.name==='open_project_workspace_v81')._meta['openai/ui']={entrypoints:[{type:'thread'}]};return r}),/Incompatible opener/);
 await assert.rejects(()=>verifyUnifiedRuntime(async(method,params)=>{const r=(await rpc(method,params)).result;if(method==='resources/read')r.contents[0]._meta['openai/ui'].availableDisplayModes=['fullscreen'];return r}),/Incompatible display mode/);
 const privateClaim=(await rpc('tools/list')).result.tools.find(t=>t.name==='claim_unified_panel_activity_v81');assert.deepEqual(privateClaim._meta.ui.visibility,['app']);
 for(const previous of ['ui://widget/agent-control-execution-v81-r2.html','ui://widget/agent-control-execution-v81-r3.html','ui://widget/agent-control-execution-v81-r4.html','ui://widget/agent-control-execution-v81-r5.html','ui://widget/agent-control-execution-v81-r6.html','ui://widget/agent-control-execution-v81-r7.html','ui://widget/agent-control-execution-v81-r8-inline.html']){
  const alias=(await rpc('resources/read',{uri:previous})).result.contents[0];assert.equal(alias.uri,previous);assert.equal(alias.text,resource.text);assert.deepEqual(alias._meta['openai/ui'],resource._meta['openai/ui']);
 }
 assert.ok((await rpc('resources/read',{uri:unifiedWorkspaceUri})).error);
});
