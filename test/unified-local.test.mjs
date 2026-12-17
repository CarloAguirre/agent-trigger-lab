import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {hash,methodology} from '@agent/contracts/planning';
import {createUnifiedLinkHandler} from '../apps/api/dist/modules/orchestration/infrastructure/unified-link-http.js';
import {createUnifiedLinkClient} from '../apps/mcp/dist/modules/workspace/unified-link-client.mjs';
import {createLab} from '../apps/mcp/dist/main.mjs';
import {createUnifiedLaunchLifecycle} from '../apps/api/dist/modules/orchestration/services/unified-launch-lifecycle.js';
import {createUnifiedLocalService} from '../apps/api/dist/modules/orchestration/services/unified-local.service.js';
import {createUnifiedLocalHandler} from '../apps/api/dist/modules/orchestration/infrastructure/unified-local-http.js';
import {LocalSecurityPolicy} from '../apps/api/dist/security/local-security.policy.js';
const id='12345678-1234-1234-1234-123456789abc',other='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',token='a'.repeat(64);
function fixture(extra={}){
 const project={id,name:'Synthetic',source:{sha256:'a'.repeat(64)}},scope={files:[],directories:['src'],maxAgentActivities:1};
 const snapshot={schema:2,projectId:id,projectName:project.name,edtSha:project.source.sha256,repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['src/a.ts']},methodology,activities:[{id:'a',scope:'DEVELOPMENT'}],assumptions:[],stages:[]};
 const context={...snapshot,contextHash:hash(snapshot)},prepared={phase:'CONTEXT_READY',context,pstackRef:methodology.commit,createdAt:new Date().toISOString()};
 const records=new Map(),snapshots=new Map(),store={async insert(s,p){records.set(s.grant.id,structuredClone(s));snapshots.set(s.contextRevisionHash,structuredClone(p))},async read(id){return structuredClone(records.get(id)??null)},async readPlanning(id,rev){return structuredClone(snapshots.get(rev)??null)},async compareAndSet(id,version,next,plan){if(records.get(id)?.version!==version)return false;records.set(id,structuredClone(next));if(plan)snapshots.set(next.planRevisionHash,structuredClone(plan));return true}};
 const lifecycle=createUnifiedLaunchLifecycle(store);
 let calls=0,idle=true,prior=null;
 const service=createUnifiedLocalService({lifecycle,active:async()=>[...records.values()].find(r=>!['STOPPED','EXPIRED'].includes(r.phase))??null,project:async()=>project,current:async()=>({version:7,integrations:{},planner:prior}),prepare:async()=>{calls++;return prepared},assertIdle:async()=>{if(!idle)throw Error('Busy')},assertOwned:()=>{},...extra});
 return {service,lifecycle,scope,records,prepared,calls:()=>calls,busy:()=>idle=false,setPrior:s=>{prior=s}};
}
test('Local Play builds one prompt from server context, retains exact project revision and cannot replace active launch',async()=>{
 const f=fixture();
 const attempts=await Promise.allSettled([f.service.issue(id),f.service.issue(id)]);
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
 const {status,prompt}=attempts.find(x=>x.status==='fulfilled').value;
 assert.equal(status.phase,'WAITING_LINK');assert.match(prompt,/open_project_workspace_v81/);assert.match(prompt,/no modifiques repositorios/);assert.match(prompt,/scope es EXTERNAL, usa mode EXTERNAL/);assert.match(prompt,/PREVALIDATION_REJECTED/);assert.match(prompt,/La EDT define actividades/);assert.match(prompt,/context\.repository/);assert.match(prompt,/discrepancia por sí sola no constituye un blocker/);for(const p of methodology.principles)assert.ok(prompt.includes(p.id));
 const bootstrap=/bootstrap ([a-f0-9]{64})\./.exec(prompt)[1];
 assert.equal(f.records.get(status.launchId).projectVersion,7);
 assert.deepEqual(f.records.get(status.launchId).grant.scope,f.scope);
 assert.ok(!JSON.stringify(f.records.get(status.launchId)).includes(bootstrap));
 assert.deepEqual(await f.service.active(id),status);assert.equal(await f.service.active(other),null);
 await assert.rejects(()=>f.service.stop(other,status.launchId));
 await f.lifecycle.link(status.launchId,bootstrap);
 assert.equal((await f.service.stop(id,status.launchId)).phase,'STOPPED');
 f.busy();await assert.rejects(()=>f.service.issue(id));
 assert.equal(f.calls(),1);
});
test('Local unified endpoint requires dashboard auth and same origin, rejects client supplied context and hides bootstrap after issuance',async t=>{
 const f=fixture();let handler;
 const server=http.createServer((req,res)=>{if(!handler(req,res)){res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const port=server.address().port,origin='http://127.0.0.1:'+port,url=origin+'/api/projects/'+id+'/unified-launch';
 handler=createUnifiedLocalHandler(new LocalSecurityPolicy(port,null,token),f.service);
 const auth={Authorization:'Bearer '+token},post=(data,headers={},target=url)=>fetch(target,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
 assert.equal((await post({},{Origin:origin})).status,401);
 assert.equal((await post({},auth)).status,403);
 assert.equal((await post({},{...auth,Origin:'https://evil.test'})).status,403);
 const headers={...auth,Origin:origin};
 assert.equal((await post({context:{}},headers)).status,400);
 assert.equal((await post({scope:f.scope},headers)).status,400);
 assert.equal(f.calls(),0);
 const issued=await (await post({},headers)).json();assert.equal(issued.status.phase,'WAITING_LINK');
 const active=await (await fetch(url,{headers:auth})).json();assert.deepEqual(active,{status:issued.status});assert.equal(Object.hasOwn(active,'prompt'),false);
 assert.equal((await post({},headers,url+'/'+issued.status.launchId+'/stop')).status,200);
 assert.deepEqual(await (await fetch(url,{headers:auth})).json(),{status:null});
});

test('One prompt integrates local Play, private relay, MCP context and staged proposal without any execution',async t=>{
 const f=fixture(),bridgeKey='c'.repeat(64);let local,internal;
 const api=http.createServer((req,res)=>{if(!internal(req,res)&&!local(req,res)){res.writeHead(404);res.end()}});
 await new Promise(r=>api.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>api.close(r)));
 const port=api.address().port,origin='http://127.0.0.1:'+port,url=origin+'/api/projects/'+id+'/unified-launch';
 local=createUnifiedLocalHandler(new LocalSecurityPolicy(port,null,token),f.service);
 internal=createUnifiedLinkHandler(port,bridgeKey,f.lifecycle,()=>{});
 const client=createUnifiedLinkClient(bridgeKey,(target,opts)=>fetch(origin+new URL(target).pathname,opts));
 const {mcp}=createLab({unifiedLink:client,log:()=>{}});await new Promise(r=>mcp.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>mcp.close(r)));
 const headers={Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'};
 const localPost=(target,body)=>fetch(target,{method:'POST',headers,body:JSON.stringify(body)});
 const active=async()=>(await (await fetch(url,{headers:{Authorization:'Bearer '+token}})).json()).status;
 const rpc=async(name,args)=>(await (await fetch('http://127.0.0.1:'+mcp.address().port+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})).json()).result;
 const issued=await (await localPost(url,{})).json();
 const launchId=issued.status.launchId,bootstrap=/bootstrap ([a-f0-9]{64})\./.exec(issued.prompt)[1];
 assert.equal((await active()).phase,'WAITING_LINK');
 const opened=await rpc('open_project_workspace_v81',{launchId,bootstrap});
 const {planningKey}=opened.structuredContent,{viewKey}=opened._meta.unifiedView;
 assert.equal((await active()).phase,'LINKED');
 assert.equal((await rpc('get_unified_workspace_status_v81',{launchId,viewKey})).structuredContent.phase,'LINKED');
 const args={launchId,planningKey},context=(await rpc('get_unified_plan_context_v81',args)).structuredContent.context;
 assert.equal(context.projectId,id);
 const proposal={contextHash:context.contextHash,activities:[{id:'a',mode:'AGENT',objective:'Work',dependencies:[],acceptance:Array.from({length:5},(_,i)=>'Criterio '+i+': '+('á'.repeat(950))),validation:'CI',blockers:[],principles:['prove-it-works'],paths:['src/a.ts']}]};
 assert.ok(Buffer.byteLength(JSON.stringify(proposal))>4096);
 const result=await rpc('submit_unified_plan_v81',{...args,proposal});
 assert.equal(result.structuredContent.phase,'PLAN_VALIDATED');
 assert.equal((await active()).proposalHash,hash(proposal));
 assert.equal((await rpc('get_unified_workspace_status_v81',{launchId,viewKey})).structuredContent.phase,'PLAN_VALIDATED');
 assert.equal((await rpc('submit_unified_plan_v81',{...args,proposal})).isError,true);
 // The historical activity bridge has not received any job.
 assert.equal((await rpc('get_project_activity_v7',{ticket:bootstrap})).isError,true);
 assert.equal((await localPost(url+'/'+launchId+'/stop',{})).status,200);
 assert.equal(await active(),null);
 assert.equal((await rpc('get_unified_workspace_status_v81',{launchId,viewKey})).isError,true);
});

test('One Play accepts an abandoned legacy context but never replaces an existing proposal or reviewed plan',async()=>{
 const f=fixture();f.setPrior(f.prepared);
 const issued=await f.service.issue(id);assert.match(issued.prompt,/open_project_workspace_v81/);assert.doesNotMatch(issued.prompt,/submit_project_plan_v7/);
 await f.service.stop(id,issued.status.launchId);
 for(const phase of ['AWAITING_REVIEW','PLAN_REVIEWED']){f.setPrior({...f.prepared,phase});await assert.rejects(()=>f.service.issue(id),/ya tiene un plan/)}
 assert.equal(f.calls(),1);
});

test('Global Play routes selected provider, persists immutable profile and never gives Claude a Desktop prompt',async()=>{const dispatched=[];const f=fixture({globalMode:true,execution:{stop:async()=>{throw Error('unused')},expire:async()=>{throw Error('unused')}},dispatchClaude:async(...a)=>dispatched.push(a)});await assert.rejects(()=>f.service.issue(id));await assert.rejects(()=>f.service.issue(id,{profile:{agent:'CLAUDE',localCd:true,integrationPr:false}}));const profile={agent:'CLAUDE',localCd:false,integrationPr:true};await assert.rejects(()=>f.service.issue(id,{profile,workspace:'C:/repo'}));const r=await f.service.issue(id,{profile});assert.equal(r.prompt,'');assert.deepEqual(r.status.profile,profile);assert.deepEqual(f.records.get(r.status.launchId).profile,profile);assert.equal(dispatched.length,1);assert.equal(dispatched[0].length,2);assert.ok(!JSON.stringify(f.records.get(r.status.launchId)).includes('C:/repo'));});

test('Global Desktop Play does not dispatch to Claude and retains one prompt',async()=>{const f=fixture({globalMode:true,execution:{stop:async()=>{throw Error('unused')},expire:async()=>{throw Error('unused')}},dispatchClaude:async()=>{throw Error('wrong agent')}});const profile={agent:'DESKTOP',localCd:true,integrationPr:false};const r=await f.service.issue(id,{profile});assert.match(r.prompt,/open_project_workspace_v81/);assert.deepEqual(r.status.profile,profile);});

test('Dashboard Stop revokes then drains the exact Claude launch before allowing another Play',async()=>{
 let release,entered;const waiting=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 const f=fixture({globalMode:true,execution:{stop:async id=>f.lifecycle.stop(id),expire:async id=>f.lifecycle.expire(id)},dispatchClaude:async()=>{},drainClaude:async launchId=>{
  assert.equal(f.records.get(launchId).phase,'STOPPED');entered();await waiting;
 }});
 const profile={agent:'CLAUDE',localCd:false,integrationPr:true};
 const issued=await f.service.issue(id,{profile});
 const stopped=f.service.stop(id,issued.status.launchId);
 await started;
 await assert.rejects(f.service.issue(id,{profile}),/finalizando la pausa/);
 release();assert.equal((await stopped).phase,'STOPPED');
});
