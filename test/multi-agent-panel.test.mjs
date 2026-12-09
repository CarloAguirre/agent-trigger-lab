import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readMultiAgentResource,multiAgentResource} from '../apps/mcp/dist/resources/multi-agent.mjs';
const id='12345678-1234-1234-1234-123456789abc',lease='12345678-1234-1234-1234-123456789abd',viewKey='a'.repeat(64),dispatchKey='b'.repeat(64);
const meta={multiAgentView:{sessionId:id,viewKey,dispatchKey}},output={sessionId:id,agentId:'agent-1',phase:'BOUND',provider:'chatgpt'};
function harness(){
 const script=readMultiAgentResource(multiAgentResource.uri).contents[0].text.match(/<script>([\s\S]*?)<\/script>/)[1],handlers={},posted=[],timers=new Map();
 const elements=Object.fromEntries(['agent','status','activity','stop'].map(id=>[id,{textContent:'',disabled:true,addEventListener(){}}]));let seq=0;
 const parent={postMessage:m=>posted.push(JSON.parse(JSON.stringify(m)))},window={parent,openai:{},addEventListener:(name,fn)=>handlers[name]=fn};
 runInNewContext(script,{window,document:{getElementById:id=>elements[id]},setTimeout:(fn,ms)=>{const i=++seq;timers.set(i,{fn,ms});return i},clearTimeout:i=>timers.delete(i)});
 const send=(m,source=parent)=>handlers.message({source,data:{jsonrpc:'2.0',...m}});
 const advance=ms=>{for(const [id,t] of [...timers])if(t.ms===ms){timers.delete(id);t.fn()}};
 return {send,advance,posted,elements,timers,handlers,window};
}
const ready={sessionId:id,agentId:'agent-1',phase:'READY',activityId:'api',dispatchLeaseId:lease};
const projectId='12345678-1234-1234-1234-123456789abe';
const claimed={deliveryProtocol:1,sessionId:id,phase:'CLAIMED',activity:{projectId,repository:'Example/sandbox',agentId:'agent-1',provider:'chatgpt',lease:{leaseId:lease,agentId:'agent-1',activityId:'api',branch:'experiment/activity-'+projectId+'/abc/1',baseSha:'c'.repeat(40),expiresAt:Date.now()+600000},activity:{id:'api',mode:'AGENT',paths:['src/api.ts'],objective:'API',acceptance:['CI'],validation:'CI',principles:['prove-it-works'],blockers:[]}}};
function preflight(h){
 const call=h.posted.at(-1);assert.equal(call.params.name,'dispatch_multi_agent_activity_v90');assert.deepEqual(call.params.arguments,{sessionId:id,dispatchKey,leaseId:id});
 h.send({id:call.id,result:{structuredContent:{deliveryProtocol:1,sessionId:id,phase:'PREFLIGHT_OK'}}});h.advance(3000);
}
function start(h){
 h.send({id:1,result:{}});h.send({method:'ui/notifications/tool-result',params:{_meta:meta,structuredContent:output}});h.advance(3000);preflight(h);
 h.send({id:h.posted.at(-1).id,result:{structuredContent:ready}});return h.posted.at(-1);
}
function deliver(h,payload=claimed){
 const call=h.posted.at(-1);assert.equal(call.params.name,'dispatch_multi_agent_activity_v90');
 h.send({id:call.id,result:{structuredContent:payload}});return h.posted.at(-1);
}
test('Panel hydrates split private metadata, claims durably before sending a scoped message, and never includes credentials',()=>{
 const h=harness();h.send({id:1,result:{}});h.handlers['openai:set_globals']({detail:{globals:{toolResponseMetadata:meta}}});h.advance(3000);
 assert.ok(!h.posted.some(m=>m.method==='tools/call'));
 h.handlers['openai:set_globals']({detail:{globals:{toolOutput:output}}});h.advance(3000);preflight(h);
 assert.deepEqual(h.posted.at(-1).params.arguments,{sessionId:id,viewKey});
 h.send({id:h.posted.at(-1).id,result:{structuredContent:ready}});
 assert.deepEqual(h.posted.at(-1).params.arguments,{sessionId:id,dispatchKey,leaseId:lease});
 assert.ok(!h.posted.some(m=>m.method==='ui/message'));
 const message=deliver(h);assert.equal(message.method,'ui/message');
 const body=JSON.stringify(message);for(const k of [viewKey,dispatchKey,'modelKey','dispatchKey','viewKey'])assert.ok(!body.includes(k));
 for(const field of ['Example/sandbox','src/api.ts','c'.repeat(40),'experiment/activity-'])assert.ok(body.includes(field));
 h.send({id:message.id});h.advance(3000);
 h.send({id:h.posted.at(-1).id,result:{structuredContent:{...ready,phase:'CLAIMED',dispatchLeaseId:null}}});
 assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);
 assert.ok(!h.posted.some(m=>m.params?.name==='stop_multi_agent_v90'));
 h.send({method:'ui/resource-teardown',id:99});assert.equal(h.timers.size,0);
});
test('Rejected continuation revokes dispatch instead of retrying',()=>{
 const h=harness();start(h);const message=deliver(h);
 h.send({id:message.id,error:{code:-1}});const stop=h.posted.at(-1);assert.equal(stop.params.name,'stop_multi_agent_v90');
 h.send({id:stop.id,result:{structuredContent:{dispatchRevoked:true}}});assert.equal(h.timers.size,0);assert.match(h.elements.status.textContent,/CONTINUATION_REJECTED/);
});
test('Wrong lease, agent, expiry, missing result or protocol prevents message and fences',()=>{
 for(const payload of [undefined,{...claimed,deliveryProtocol:0},{...claimed,activity:{...claimed.activity,agentId:'agent-2'}},{...claimed,activity:{...claimed.activity,lease:{...claimed.activity.lease,leaseId:id}}},{...claimed,activity:{...claimed.activity,lease:{...claimed.activity.lease,expiresAt:1}}}]){
  const h=harness();start(h);const call=h.posted.at(-1);h.send({id:call.id,result:{structuredContent:payload}});
  assert.equal(h.posted.at(-1).params.name,'stop_multi_agent_v90');assert.ok(!h.posted.some(m=>m.method==='ui/message'));
 }
});
test('Missing durable claim acknowledgement fences without delivering work or retrying',()=>{
 const h=harness();start(h);h.advance(30000);const stop=h.posted.at(-1);assert.equal(stop.params.name,'stop_multi_agent_v90');
 h.send({id:stop.id,result:{structuredContent:{dispatchRevoked:true}}});assert.match(h.elements.status.textContent,/CLAIM_TIMEOUT/);
 assert.ok(!h.posted.some(m=>m.method==='ui/message'));assert.equal(h.posted.filter(m=>m.params?.name==='dispatch_multi_agent_activity_v90'&&m.params.arguments.leaseId!==id).length,1);
});
test('Missing continuation acknowledgement still fences after 30 seconds and retains cause',()=>{
 const h=harness();start(h);deliver(h);h.advance(15000);assert.equal(h.posted.at(-1).method,'ui/message');
 h.advance(30000);const stop=h.posted.at(-1);assert.equal(stop.params.name,'stop_multi_agent_v90');
 h.send({id:stop.id,result:{structuredContent:{dispatchRevoked:true}}});assert.match(h.elements.status.textContent,/CONTINUATION_TIMEOUT/);assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);
});

test('Missing or rejected dispatch preflight cannot begin polling or authorize work',()=>{
 for(const reply of [{error:{code:-32601}},{result:{structuredContent:{deliveryProtocol:0,sessionId:id,phase:'PREFLIGHT_OK'}}},null]){
  const h=harness();h.send({id:1,result:{}});h.send({method:'ui/notifications/tool-result',params:{_meta:meta,structuredContent:output}});h.advance(3000);
  const req=h.posted.at(-1);assert.equal(req.params.arguments.leaseId,id);
  if(reply)h.send({id:req.id,...reply});else h.advance(12000);
  const stop=h.posted.at(-1);assert.equal(stop.params.name,'stop_multi_agent_v90');
  h.send({id:stop.id,result:{structuredContent:{dispatchRevoked:true}}});
  assert.match(h.elements.status.textContent,/PREFLIGHT_/);assert.equal(h.timers.size,0);
  assert.ok(!h.posted.some(m=>m.method==='ui/message'||m.params?.name==='get_multi_agent_status_v90'));
 }
});
