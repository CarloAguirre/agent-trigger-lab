import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {randomUUID,createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createLab} from '../apps/mcp/dist/main.mjs';
import {createMultiClaimHandler} from '../apps/api/dist/modules/multi-agent/infrastructure/multi-claim-http.js';
import {createMultiClaimClient} from '../apps/mcp/dist/modules/workspace/multi-claim-client.mjs';
import {createMultiMcpClient} from '../apps/api/dist/modules/multi-agent/infrastructure/multi-mcp-client.js';

const listen=s=>new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
const close=s=>new Promise(resolve=>s.close(resolve));
const now=()=>1000;
const projectId=randomUUID(),executionId=randomUUID(),proposalHash='a'.repeat(64),repository='Example/sandbox';
const binding=agentId=>({projectId,executionId,proposalHash,repository,agentId,provider:'chatgpt'});
function task(agentId,id){
 return {...binding(agentId),lease:{leaseId:randomUUID(),activityId:id,agentId,attempt:1,baseSha:'b'.repeat(40),branch:'experiment/activity-'+projectId+'/'+createHash('sha256').update(id).digest('hex')+'/1',expiresAt:20000},activity:{id,mode:'AGENT',paths:['src/'+id+'.ts'],objective:'Implement '+id,dependencies:[],blockers:[],validation:'CI',acceptance:['CI'],principles:['prove-it-works']}};
}
// The host is simulated; the exact HTML resource, registry, HTTP claim
// transport and authorization logic are the production implementations.
function panel(html,bindResult){
 const handlers={},posted=[],timers=new Map();let seq=0;
 const elements=Object.fromEntries(['agent','status','activity','stop'].map(id=>[id,{textContent:'',disabled:true,addEventListener(){}}]));
 const parent={postMessage:m=>posted.push(JSON.parse(JSON.stringify(m)))};
 const window={parent,openai:{},addEventListener:(name,fn)=>handlers[name]=fn};
 const code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 runInNewContext(code,{window,Date:{now},document:{getElementById:id=>elements[id]},setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq},clearTimeout:id=>timers.delete(id)});
 const send=m=>handlers.message({source:parent,data:{jsonrpc:'2.0',...m}});
 const advance=ms=>{for(const [id,t] of [...timers])if(t.ms===ms){timers.delete(id);t.fn()}};
 send({id:1,result:{}});send({method:'ui/notifications/tool-result',params:bindResult});
 return {send,advance,posted,elements,timers,last:()=>posted.at(-1)};
}
test('Two actual panel resources dispatch only their own persisted task over HTTP; next task needs no model credential',async t=>{
 const bridgeKey='c'.repeat(64),claimKey='d'.repeat(64),pending=new Map(),confirmed=[];
 let notify;const notified=()=>new Promise(resolve=>{notify=resolve});
 let handler;const backend=createServer((req,res)=>{if(!handler(req,res)){res.statusCode=404;res.end()}});
 await listen(backend);t.after(()=>close(backend));
 handler=createMultiClaimHandler(backend.address().port,claimKey,async c=>{
  return new Promise(resolve=>{pending.set(c.activity.id,()=>{confirmed.push(c);resolve(true)});notify?.()});
 },()=>{});
 const lab=createLab({log:()=>{},multiAgent:{bridgeKey,now,commitClaim:createMultiClaimClient(claimKey,fetch,backend.address().port)}});
 await Promise.all([listen(lab.mcp),listen(lab.admin)]);t.after(()=>Promise.all([close(lab.mcp),close(lab.admin)]));
 const supervisor=createMultiMcpClient(bridgeKey,fetch,lab.admin.address().port);
 const rpc=async(method,params={})=>(await (await fetch('http://127.0.0.1:'+lab.mcp.address().port+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json()).result;
 const catalog=(await rpc('tools/list')).tools;
 assert.equal(catalog.find(x=>x.name==='dispatch_multi_agent_activity_v90')._meta.ui.visibility[0],'app');
 assert.ok(!catalog.some(x=>x.name==='get_multi_agent_activity_v90'));
 const uri=catalog.find(x=>x.name==='bind_multi_agent_v90')._meta.ui.resourceUri;
 assert.equal(uri,'ui://widget/acc-multi-agent-v90-r4.html');
 const canonical=(await rpc('resources/read',{uri})).contents[0];
 assert.equal(canonical.uri,uri);
 const staleUri='ui://widget/acc-multi-agent-v90-r2.html';
 const stale=(await rpc('resources/read',{uri:staleUri,_meta:{'openai/userLocation':{city:'Example',country:'CL'}}})).contents[0];
 assert.deepEqual(stale,{...canonical,uri:staleUri});
 const previousUri='ui://widget/acc-multi-agent-v90-r3.html';
 assert.deepEqual((await rpc('resources/read',{uri:previousUri})).contents[0],{...canonical,uri:previousUri});
 const oldestUri='ui://widget/acc-multi-agent-v90-r1.html';
 assert.deepEqual((await rpc('resources/read',{uri:oldestUri})).contents[0],{...canonical,uri:oldestUri});
 const resources=(await rpc('resources/list')).resources;
 assert.ok(resources.some(r=>r.uri===uri));
 assert.ok(!resources.some(r=>r.uri===staleUri||r.uri===oldestUri));
 const grants=await Promise.all(['a','b'].map(agentId=>supervisor.issue(binding(agentId),60000)));
 const results=await Promise.all(grants.map(g=>rpc('tools/call',{name:'bind_multi_agent_v90',arguments:g})));
 const panels=results.map((r,i)=>panel(i===0?stale.text:canonical.text,r));
 const creds=results.flatMap(r=>[r._meta.multiAgentView.dispatchKey,r._meta.multiAgentView.viewKey]);
 for(const r of results)assert.equal(r.structuredContent.modelKey,undefined);
 const hostTool=async h=>{
  const req=h.last();assert.equal(req.method,'tools/call');
  const result=await rpc(req.method,req.params);h.send({id:req.id,result});return result;
 };
 async function announced(h){h.advance(3000);await hostTool(h);assert.equal(h.last().params.name,'dispatch_multi_agent_activity_v90')}
 const ca=task('a','api'),cb=task('b','web');
 await Promise.all(panels.map(async h=>{h.advance(3000);const p=await hostTool(h);assert.equal(p.structuredContent.phase,'PREFLIGHT_OK')}));
 assert.ok((await supervisor.status()).every(s=>!s.panelReady));assert.equal(confirmed.length,0);
 await Promise.all(panels.map(async h=>{h.advance(3000);await hostTool(h)}));
 await supervisor.attach(grants[0].sessionId,ca);await supervisor.attach(grants[1].sessionId,cb);
 await Promise.all(panels.map(announced));
 // Backend deliberately holds both claims. No message until its confirmation.
 const waiting=notified(),dispatches=panels.map(hostTool);
 await waiting;while(pending.size<2)await notified();
 assert.equal(confirmed.length,0);assert.ok(panels.every(h=>!h.posted.some(m=>m.method==='ui/message')));
 pending.get('web')();await dispatches[1];assert.equal(panels[1].last().method,'ui/message');
 assert.ok(!panels[0].posted.some(m=>m.method==='ui/message'));
 pending.get('api')();await dispatches[0];
 for(const [i,h] of panels.entries()){
  const m=h.last(),c=[ca,cb][i],other=[cb,ca][i];assert.equal(m.method,'ui/message');
  const message=m.params.content[0].text;
  const payload=JSON.parse(message.split('Contexto de trabajo aprobado: ')[1]);
  assert.deepEqual(payload.paths,c.activity.paths);assert.equal(payload.activityId,c.activity.id);assert.equal(payload.branch,c.lease.branch);assert.equal(payload.baseSha,c.lease.baseSha);
  assert.ok(!message.includes(other.lease.branch));for(const credential of [...creds,...grants.map(g=>g.bootstrap),bridgeKey,claimKey])assert.ok(!message.includes(credential));
  h.send({id:m.id}); // Desktop-compatible empty acknowledgement
  h.advance(3000);await hostTool(h);
  assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);
 }
 assert.deepEqual(confirmed.map(c=>c.activity.id),['web','api']);
 await supervisor.complete(grants[0].sessionId,ca.lease.leaseId);
 const next=task('a','tests');await supervisor.attach(grants[0].sessionId,next);
 await announced(panels[0]);
 const seen=notified(),third=hostTool(panels[0]);await seen;pending.get('tests')();await third;
 assert.equal(panels[0].posted.filter(m=>m.method==='ui/message').length,2);
 assert.equal(panels[1].posted.filter(m=>m.method==='ui/message').length,1);
 assert.equal(JSON.parse(panels[0].last().params.content[0].text.split('Contexto de trabajo aprobado: ')[1]).activityId,'tests');
 await supervisor.stop();assert.ok((await supervisor.status()).every(s=>s.phase==='REVOKED'));
});


test('Historical multi-agent resources are exact read-only aliases, limited to v9 mode',async t=>{
 const labs=[createLab({log:()=>{},multiAgent:{bridgeKey:'c'.repeat(64),commitClaim:async()=>{throw Error('Resource read must not claim')}}}),createLab({log:()=>{}})];
 await Promise.all(labs.map(l=>listen(l.mcp)));t.after(()=>Promise.all(labs.map(l=>close(l.mcp))));
 const read=async(lab,uri)=>(await (await fetch('http://127.0.0.1:'+lab.mcp.address().port+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'resources/read',params:{uri}})})).json());
 for(const revision of ['r1','r2','r3','r4']){
  const uri='ui://widget/acc-multi-agent-v90-'+revision+'.html';
  const response=await read(labs[0],uri);
  assert.equal(response.result.contents[0].uri,uri);
  assert.match(response.result.contents[0].text,/dispatch_multi_agent_activity_v90/);
  assert.doesNotMatch(response.result.contents[0].text,/get_multi_agent_activity_v90|modelKey/);
  assert.equal((await read(labs[1],uri)).error.message,'Unknown resource');
 }
 for(const uri of ['ui://widget/acc-multi-agent-v90-r0.html','ui://widget/acc-multi-agent-v90-r5.html','ui://widget/acc-multi-agent-v90-r2.html?other=1'])assert.equal((await read(labs[0],uri)).error.message,'Unknown resource');
});
