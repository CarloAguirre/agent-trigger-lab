import test from 'node:test';
import assert from 'node:assert/strict';
import {createHostProbe} from '../apps/mcp/dist/modules/workspace/host-probe.mjs';
import {readHostProbeResource,hostProbeResource} from '../apps/mcp/dist/resources/host-probe.mjs';
import {runInNewContext} from 'node:vm';
const call=(p,n,a)=>p.call(n,a).result;
test('Probe uses private view key and a public one-shot challenge; no authorization to write',()=>{
 let now=1000;const p=createHostProbe(()=>now),i=p.issue('claude');
 assert.throws(()=>p.issue('chatgpt'));
 const b=call(p,'open_acc_host_probe_v91',{probeId:i.probeId,bootstrap:i.bootstrap}),v=b._meta.hostProbeView.viewKey;
 assert.equal(b.structuredContent.modelKey,undefined);assert.ok(!JSON.stringify(b.structuredContent).includes(v));
 assert.equal(call(p,'open_acc_host_probe_v91',{probeId:i.probeId,bootstrap:i.bootstrap}).isError,true);
 assert.equal(call(p,'poll_acc_host_probe_v91',{probeId:i.probeId,viewKey:'f'.repeat(64)}).isError,true);
 const response=call(p,'poll_acc_host_probe_v91',{probeId:i.probeId,viewKey:v}).structuredContent,c=response.challenge;
 assert.equal(response.diagnosticProtocol,3);assert.ok(Number.isSafeInteger(c)&&c>=100000&&c<=999999);
 assert.equal(call(p,'poll_acc_host_probe_v91',{probeId:i.probeId,viewKey:v}).isError,true);
 assert.equal(call(p,'echo_acc_host_probe_v91',{probeId:i.probeId,modelKey:v,challenge:c}).isError,true);
 assert.equal(call(p,'echo_acc_host_probe_v91',{probeId:i.probeId,challenge:0}).isError,true);
 assert.equal(call(p,'echo_acc_host_probe_v91',{probeId:i.probeId,challenge:c}).structuredContent.phase,'ECHOED');
 assert.equal(call(p,'echo_acc_host_probe_v91',{probeId:i.probeId,challenge:c}).isError,true);
 assert.ok(!JSON.stringify(p.status()).includes(v));assert.equal(Object.hasOwn(p.status(),'challenge'),false);
 const next=p.issue('chatgpt');now=next.expiresAt;assert.equal(p.status().phase,'EXPIRED');assert.equal(call(p,'open_acc_host_probe_v91',{probeId:next.probeId,bootstrap:next.bootstrap}).isError,true);
});
test('Standard MCP Apps notification hydrates probe and timer sends a challenge without exposing view credentials',()=>{
 const p=createHostProbe(()=>1000),i=p.issue('claude'),b=call(p,'open_acc_host_probe_v91',{probeId:i.probeId,bootstrap:i.bootstrap});
 const handlers={},posted=[],timers=new Map(),status={textContent:''};let seq=0;
 const parent={postMessage:m=>posted.push(JSON.parse(JSON.stringify(m)))},window={parent,addEventListener:(n,f)=>handlers[n]=f};
 const code=readHostProbeResource(hostProbeResource.uri).contents[0].text.match(/<script>([\s\S]*?)<\/script>/)[1];
 runInNewContext(code,{window,document:{getElementById:()=>status},setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq},clearTimeout:id=>timers.delete(id)});
 const send=m=>handlers.message({source:parent,data:{jsonrpc:'2.0',...m}}),advance=ms=>{for(const [id,t] of [...timers])if(t.ms===ms){timers.delete(id);t.fn()}};
 send({id:1,result:{}});send({method:'ui/notifications/tool-result',params:b});advance(3000);
 const poll=posted.at(-1);assert.equal(poll.params.name,'poll_acc_host_probe_v91');
 send({id:poll.id,result:call(p,poll.params.name,poll.params.arguments)});
 const msg=posted.at(-1);assert.equal(msg.method,'ui/message');
 assert.ok(!JSON.stringify(msg).includes('modelKey'));assert.ok(!JSON.stringify(msg).includes(i.bootstrap));assert.ok(!JSON.stringify(msg).includes(b._meta.hostProbeView.viewKey));
 send({id:msg.id,error:{code:-1}});assert.equal(timers.size,0);assert.match(status.textContent,/rechazó/);assert.equal(p.status().phase,'CHALLENGED');
});

test('A new turn can echo the non-secret challenge without retaining any prior tool credential',()=>{
 const p=createHostProbe(()=>1000),i=p.issue('chatgpt');
 const b=call(p,'open_acc_host_probe_v91',{probeId:i.probeId,bootstrap:i.bootstrap});
 assert.equal(call(p,'echo_acc_host_probe_v91',{probeId:i.probeId,challenge:0}).isError,true);
 const c=call(p,'poll_acc_host_probe_v91',{probeId:i.probeId,viewKey:b._meta.hostProbeView.viewKey}).structuredContent;
 assert.equal(call(p,'echo_acc_host_probe_v91',{probeId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',challenge:c.challenge}).isError,true);
 assert.equal(call(p,'echo_acc_host_probe_v91',{probeId:c.probeId,challenge:c.challenge}).structuredContent.phase,'ECHOED');
 assert.equal(call(p,'echo_acc_host_probe_v91',{probeId:c.probeId,challenge:c.challenge}).isError,true);
});

test('Panel diagnoses mismatched protocol without sending any continuation or exposing payload values',()=>{
 const p=createHostProbe(()=>1000),i=p.issue('chatgpt'),b=call(p,'open_acc_host_probe_v91',{probeId:i.probeId,bootstrap:i.bootstrap});
 for(const [payload,expected] of [[{},'PROBE_PROTOCOL_MISMATCH'],[{diagnosticProtocol:3,probeId:'wrong',challenge:123456},'PROBE_ID_MISMATCH'],[{diagnosticProtocol:3,probeId:i.probeId,challenge:'invalid'},'PROBE_SAMPLE_INVALID']]){
  const handlers={},posted=[],timers=new Map(),status={textContent:''};let seq=0;
  const parent={postMessage:m=>posted.push(JSON.parse(JSON.stringify(m)))},window={parent,addEventListener:(n,f)=>handlers[n]=f};
  const code=readHostProbeResource(hostProbeResource.uri).contents[0].text.match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(code,{window,document:{getElementById:()=>status},setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq},clearTimeout:id=>timers.delete(id)});
  const send=m=>handlers.message({source:parent,data:{jsonrpc:'2.0',...m}});
  send({id:1,result:{}});send({method:'ui/notifications/tool-result',params:b});
  for(const [id,t] of [...timers])if(t.ms===3000){timers.delete(id);t.fn()}
  send({id:posted.at(-1).id,result:{structuredContent:payload}});
  assert.ok(status.textContent.includes(expected));assert.ok(!posted.some(m=>m.method==='ui/message'));assert.equal(timers.size,0);
 }
});
