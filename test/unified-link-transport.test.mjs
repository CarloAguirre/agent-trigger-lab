import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {UNIFIED_LINK_PATH} from '@agent/contracts';
import {createUnifiedLinkHandler} from '../apps/api/dist/modules/orchestration/infrastructure/unified-link-http.js';
import {createUnifiedLinkClient} from '../apps/mcp/dist/modules/workspace/unified-link-client.mjs';
import {createUnifiedLaunchLifecycle} from '../apps/api/dist/modules/orchestration/services/unified-launch-lifecycle.js';
import {hash,methodology} from '@agent/contracts/planning';
const key='a'.repeat(64),other='b'.repeat(64);
function fixture(){
 const records=new Map(),snapshots=new Map(),store={async insert(s,prepared){records.set(s.grant.id,structuredClone(s));snapshots.set(s.contextRevisionHash,structuredClone(prepared))},async readPlanning(id,revision){return structuredClone(snapshots.get(revision)??null)},async read(id){return structuredClone(records.get(id)??null)},async compareAndSet(id,version,next,plan){if(records.get(id)?.version!==version)return false;records.set(id,structuredClone(next));if(plan)snapshots.set(next.planRevisionHash,structuredClone(plan));return true}};
 const snapshot={schema:2,projectId:'12345678-1234-1234-1234-123456789abc',projectName:'Synthetic',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['src/a.ts']},methodology,activities:[{id:'a',scope:'DEVELOPMENT'}],assumptions:[],stages:[]};
 const context={...snapshot,contextHash:hash(snapshot)};
 return {lifecycle:createUnifiedLaunchLifecycle(store),prepared:{phase:'CONTEXT_READY',context,pstackRef:methodology.commit,createdAt:new Date().toISOString()},scope:{files:[],directories:['src'],maxAgentActivities:1}};
}
test('Private MCP relay authenticates the process, consumes bootstrap once and cannot issue or dispatch',async t=>{
 const f=fixture(),launch=await f.lifecycle.issue(f.prepared,f.scope,0),id=launch.status.launchId;
 let handler,owned=true;
 const server=http.createServer((req,res)=>{if(!handler(req,res)){res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const port=server.address().port,url='http://127.0.0.1:'+port+UNIFIED_LINK_PATH;
 handler=createUnifiedLinkHandler(port,key,f.lifecycle,()=>{if(!owned)throw Error('ownership lost')});
 const post=(body,headers={})=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key,...headers},body:JSON.stringify(body)});
 const link={action:'link',launchId:id,bootstrap:launch.bootstrap};
 assert.equal((await post(link,{Authorization:'Bearer '+other})).status,403);
 assert.equal((await post(link,{Origin:'http://127.0.0.1:'+port})).status,403);
 assert.equal((await post({...link,extra:true})).status,400);
 assert.equal((await post({action:'issue',launchId:id})).status,400);
 owned=false;assert.equal((await post(link)).status,409);owned=true;
 const client=createUnifiedLinkClient(key,(target,opts)=>{assert.match(target,/^http:\/\/127\.0\.0\.1:3000\/internal\/unified-workspace$/);assert.equal(opts.redirect,'error');return fetch(url,opts)});
 const linked=await client.link(id,launch.bootstrap);
 assert.equal(linked.status.phase,'LINKED');
 await assert.rejects(()=>client.link(id,launch.bootstrap));
 assert.deepEqual(await client.status(id,linked.session),linked.status);
 await assert.rejects(()=>client.status(id,other));
 const ctx=await client.context(id,linked.session);assert.deepEqual(ctx,{context:f.prepared.context,scope:f.scope});
 const proposal={contextHash:ctx.context.contextHash,activities:[{id:'a',mode:'AGENT',objective:'Work',dependencies:[],acceptance:['Observed behavior'],validation:'CI',blockers:[],principles:['prove-it-works'],paths:['src/a.ts']}]};
 await assert.rejects(()=>client.submit(id,other,proposal));
 await assert.rejects(()=>client.submit(id,linked.session,{...proposal,contextHash:other}));
 const staged=await client.submit(id,linked.session,proposal);assert.equal(staged.phase,'PLAN_VALIDATED');assert.equal(staged.proposalHash,hash(proposal));
 await assert.rejects(()=>client.start(id,linked.session));
 await assert.rejects(()=>client.stop(id,linked.session));
 await assert.rejects(()=>client.submit(id,linked.session,proposal));await assert.rejects(()=>client.context(id,linked.session));
 await f.lifecycle.stop(id);await assert.rejects(()=>client.status(id,linked.session));
});
test('Private relay rejects oversized, malformed and cross-launch responses',async()=>{
 const id='12345678-1234-1234-1234-123456789abc';
 const status={launchId:id,projectId:id,phase:'LINKED',version:1,expiresAt:Date.now()+1000,proposalHash:null};
 for(const response of [{status:{...status,launchId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'},session:key},{status,session:key,extra:'bad'},{status:{...status,version:-1},session:key}]){
  const client=createUnifiedLinkClient(key,async()=>new Response(JSON.stringify(response)));
  await assert.rejects(()=>client.link(id,key));
 }
 const client=createUnifiedLinkClient(key,async()=>new Response('x'.repeat(4097)));
 await assert.rejects(()=>client.link(id,key));
});
