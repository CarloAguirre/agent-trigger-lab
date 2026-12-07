import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readMultiAgentResource,multiAgentResource} from '../apps/mcp/dist/resources/multi-agent.mjs';
const id='12345678-1234-1234-1234-123456789abc',lease='12345678-1234-1234-1234-123456789abd',viewKey='a'.repeat(64),modelKey='b'.repeat(64);
const meta={multiAgentView:{sessionId:id,viewKey}},output={sessionId:id,agentId:'agent-1',phase:'BOUND',provider:'chatgpt',modelKey};
function harness(){
 const script=readMultiAgentResource(multiAgentResource.uri).contents[0].text.match(/<script>([\s\S]*?)<\/script>/)[1],handlers={},posted=[],timers=new Map();
 const elements=Object.fromEntries(['agent','status','activity','stop'].map(id=>[id,{textContent:'',disabled:true,addEventListener(){}}]));let seq=0;
 const parent={postMessage:m=>posted.push(JSON.parse(JSON.stringify(m)))},window={parent,openai:{},addEventListener:(name,fn)=>handlers[name]=fn};
 runInNewContext(script,{window,document:{getElementById:id=>elements[id]},setTimeout:(fn,ms)=>{const i=++seq;timers.set(i,{fn,ms});return i},clearTimeout:i=>timers.delete(i)});
 const send=(m,source=parent)=>handlers.message({source,data:{jsonrpc:'2.0',...m}});
 const advance=ms=>{for(const [id,t] of [...timers])if(t.ms===ms){timers.delete(id);t.fn()}};
 return {send,advance,posted,elements,timers,handlers,window};
}
test('Panel hydrates split private metadata, sends one scoped continuation and never puts keys in user message',()=>{
 const h=harness();h.send({id:1,result:{}});h.handlers['openai:set_globals']({detail:{globals:{toolResponseMetadata:meta}}});h.advance(3000);
 assert.ok(!h.posted.some(m=>m.method==='tools/call'));
 h.handlers['openai:set_globals']({detail:{globals:{toolOutput:output}}});h.advance(3000);
 const poll=h.posted.at(-1);assert.deepEqual(poll.params.arguments,{sessionId:id,viewKey});
 const s={sessionId:id,agentId:'agent-1',phase:'READY',activityId:'api',dispatchLeaseId:lease};
 h.send({id:poll.id,result:{structuredContent:s}});const message=h.posted.at(-1);
 assert.equal(message.method,'ui/message');assert.ok(!JSON.stringify(message).includes(viewKey));assert.ok(!JSON.stringify(message).includes(modelKey));
 h.send({id:message.id,result:{}});h.advance(3000);const next=h.posted.at(-1);
 h.send({id:next.id,result:{structuredContent:{...s,dispatchLeaseId:null}}});
 assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);
 h.send({method:'ui/resource-teardown',id:99});assert.equal(h.timers.size,0);
});
test('Rejected continuation revokes dispatch instead of retrying',()=>{
 const h=harness();h.send({id:1,result:{}});h.send({method:'ui/notifications/tool-result',params:{_meta:meta,structuredContent:output}});h.advance(3000);
 const p=h.posted.at(-1);h.send({id:p.id,result:{structuredContent:{sessionId:id,agentId:'agent-1',phase:'READY',activityId:'api',dispatchLeaseId:lease}}});
 h.send({id:h.posted.at(-1).id,error:{code:-1}});const stop=h.posted.at(-1);assert.equal(stop.params.name,'stop_multi_agent_v90');
 h.send({id:stop.id,result:{structuredContent:{dispatchRevoked:true}}});assert.equal(h.timers.size,0);assert.match(h.elements.status.textContent,/revocado/);assert.match(h.elements.status.textContent,/CONTINUATION_REJECTED/);
});

test('Desktop empty correlated acknowledgement does not revoke or repeat a dispatch',()=>{
 const h=harness();h.send({id:1,result:{}});h.send({method:'ui/notifications/tool-result',params:{_meta:meta,structuredContent:output}});h.advance(3000);
 const p=h.posted.at(-1);const ready={sessionId:id,agentId:'agent-1',phase:'READY',activityId:'api',dispatchLeaseId:lease};
 h.send({id:p.id,result:{structuredContent:ready}});const msg=h.posted.at(-1);
 h.send({id:msg.id});h.advance(3000);
 const poll=h.posted.at(-1);assert.equal(poll.params.name,'get_multi_agent_status_v90');
 h.send({id:poll.id,result:{structuredContent:{...ready,dispatchLeaseId:null}}});
 assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);
 assert.ok(!h.posted.some(m=>m.params?.name==='stop_multi_agent_v90'));
});
test('Missing continuation acknowledgement still fences after 30 seconds and retains cause',()=>{
 const h=harness();h.send({id:1,result:{}});h.send({method:'ui/notifications/tool-result',params:{_meta:meta,structuredContent:output}});h.advance(3000);
 h.send({id:h.posted.at(-1).id,result:{structuredContent:{sessionId:id,agentId:'agent-1',phase:'READY',activityId:'api',dispatchLeaseId:lease}}});
 h.advance(15000);assert.equal(h.posted.at(-1).method,'ui/message');
 h.advance(30000);const stop=h.posted.at(-1);assert.equal(stop.params.name,'stop_multi_agent_v90');
 h.send({id:stop.id,result:{structuredContent:{dispatchRevoked:true}}});
 assert.match(h.elements.status.textContent,/CONTINUATION_TIMEOUT/);assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);
});
