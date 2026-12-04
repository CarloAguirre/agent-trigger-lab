import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import { createLab } from '../src/server.mjs';

test('MCP lifecycle, synthetic event and isolation', async t => {
  const {mcp,admin}=createLab();
  await Promise.all([mcp,admin].map(s=>new Promise(resolve=>s.listen(0,'127.0.0.1',resolve))));
  t.after(async()=>{await Promise.all([mcp,admin].map(s=>new Promise(resolve=>s.close(resolve))));});
  const base=`http://127.0.0.1:${mcp.address().port}`, local=`http://127.0.0.1:${admin.address().port}`;
  async function rpc(method,params={}){const r=await fetch(base+'/mcp',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}); assert.equal(r.status,200);return r.json();}
  const read=async()=> (await rpc('tools/call',{name:'get_latest_report'})).result.structuredContent.report;
  assert.equal((await rpc('initialize',{protocolVersion:'2025-11-25'})).result.protocolVersion,'2025-11-25');
  const listed=(await rpc('tools/list')).result.tools;
  assert.equal(listed.length,4);
  assert.equal(listed.find(t=>t.name==='render_probe')._meta.ui.resourceUri,'ui://widget/render-probe-v2.html');
  const probe=(await rpc('resources/read',{uri:'ui://widget/render-probe-v2.html'})).result.contents[0];
  assert.equal(probe.mimeType,'text/html;profile=mcp-app');
  assert.match(probe.text,/ui\/initialize/);
  assert.match(probe.text,/ui\/notifications\/initialized/);
  assert.doesNotMatch(probe.text,/sendFollowUpMessage|setTimeout|setInterval/);
  // Verify the UI only requests a message after initialization and a real user click.
  const posted=[], elements={status:{},send:{disabled:true}}, handlers={};
  const parent={postMessage(message){posted.push(message);}};
  const window={parent,addEventListener(type,handler){handlers[type]=handler;}};
  elements.send.addEventListener=(type,handler)=>{handlers[type]=handler;};
  vm.runInNewContext(probe.text.match(/<script>([\s\S]*?)<\/script>/)[1],{window,document:{getElementById(id){return elements[id];}}});
  assert.equal(posted.length,1);
  assert.equal(posted[0].method,'ui/initialize');
  handlers.click({isTrusted:true});
  assert.equal(posted.length,1);
  handlers.message({source:parent,data:{jsonrpc:'2.0',id:1,result:{}}});
  assert.equal(elements.send.disabled,false);
  assert.equal(posted[1].method,'ui/notifications/initialized');
  handlers.click({isTrusted:false});
  assert.equal(posted.length,2);
  handlers.click({isTrusted:true});
  handlers.click({isTrusted:true});
  assert.equal(posted.length,3);
  assert.equal(posted[2].method,'ui/message');
  assert.match(posted[2].params.content[0].text,/ACK-MCP-V2/);
  handlers.message({source:parent,data:{jsonrpc:'2.0',id:2,error:{code:-1,message:'denied'}}});
  assert.match(elements.status.textContent,/rechazó/);
  assert.equal(elements.send.disabled,true);

  assert.equal((await rpc('tools/call',{name:'render_probe'})).result.structuredContent.probe,'render-v2');
  const eventTool=listed.find(t=>t.name==='event_probe_v3');
  assert.equal(eventTool._meta.ui.resourceUri,'ui://widget/event-probe-v3.html');
  const eventProbe=(await rpc('resources/read',{uri:eventTool._meta.ui.resourceUri})).result.contents[0];
  assert.equal(eventProbe.mimeType,'text/html;profile=mcp-app');
  assert.match(eventProbe.text,/Autorizar un evento FAIL/);
  assert.equal((await rpc('tools/call',{name:'event_probe_v3'})).result.structuredContent.probe,'event-v3');
  const widget=(await rpc('resources/read',{uri:'ui://widget/trigger-lab.html'})).result.contents[0];
  assert.match(widget.text,/sendFollowUpMessage/);assert.equal(widget.mimeType,'text/html;profile=mcp-app');
  assert.equal(await read(),null);
  assert.equal((await fetch(base+'/emit',{method:'POST'})).status,404);
  async function emit(status, extra={}){return fetch(local+'/emit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({status,...extra})});}
  assert.equal((await emit('invalid')).status,400);
  assert.equal((await emit('FAIL',{error:'untrusted arbitrary text'})).status,201);
  const first=await read();assert.equal(first.status,'FAIL');assert.equal(first.source,'synthetic');assert.match(first.error,/synthetic/);
  assert.equal((await emit('PASS')).status,201);const second=await read();assert.equal(second.status,'PASS');assert.notEqual(first.id,second.id);
  assert.equal((await rpc('tools/call',{name:'get_latest_report',arguments:{unexpected:1}})).error.code,-32602);
  assert.equal((await rpc('unknown')).error.code,-32601);
});

function eventHarness(){
  const html=readFileSync(new URL('../src/event-probe.html',import.meta.url),'utf8');
  const elements={arm:{},cancel:{},status:{},report:{}},handlers={},posted=[],timers=new Map();
  let clock=0,tid=0;
  const parent={postMessage(msg){posted.push(msg);}};
  const window={parent,addEventListener(type,fn){handlers[type]=fn;}};
  for(const name of ['arm','cancel'])elements[name].addEventListener=(type,fn)=>{handlers[name]=fn;};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{
    window,document:{getElementById(id){return elements[id];}},
    Date:{now:()=>clock},setTimeout(fn,ms){timers.set(++tid,{fn,at:clock+ms});return tid;},
    clearTimeout(id){timers.delete(id);}
  });
  const receive=msg=>handlers.message({source:parent,data:{jsonrpc:'2.0',...msg}});
  const advance=ms=>{const end=clock+ms;for(;;){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;clock=next[1].at;timers.delete(next[0]);next[1].fn();}clock=end;};
  const lastCall=()=>posted.filter(x=>x.method==='tools/call').at(-1);
  const report=value=>receive({id:lastCall().id,result:{structuredContent:{report:value}}});
  const messages=()=>posted.filter(x=>x.method==='ui/message');
  receive({id:1,result:{}});
  return {elements,handlers,posted,timers,receive,advance,lastCall,report,messages,arm:()=>handlers.arm({isTrusted:true})};
}
const old={id:'ac060acf-3eaf-4f02-8785-0bb348f0b8ab',taskId:'LAB-001',source:'synthetic',status:'FAIL'};
const fresh={...old,id:'dc060acf-3eaf-4f02-8785-0bb348f0b8ab'};
test('event v3 requires consent, ignores existing event and PASS, requests one ACK on fresh FAIL',()=>{
  const h=eventHarness();h.advance(10000);assert.equal(h.lastCall(),undefined);
  h.handlers.arm({isTrusted:false});assert.equal(h.lastCall(),undefined);
  h.arm();h.report(old);h.advance(5000);h.report(old);assert.equal(h.messages().length,0);
  h.advance(5000);h.report({...fresh,status:'PASS'});assert.equal(h.messages().length,0);
  h.advance(5000);h.report(fresh);assert.equal(h.messages().length,1);
  assert.match(h.messages()[0].params.content[0].text,/ACK-MCP-V3 dc060acf/);
  h.receive({id:h.messages()[0].id,error:{code:-1,message:'denied'}});
  assert.match(h.elements.status.textContent,/rechazó/);
  h.arm();h.advance(120000);assert.equal(h.messages().length,1);assert.equal(h.timers.size,0);
});
test('event v3 cancel, timeout and late tool response cannot send',()=>{
  for(const mode of ['cancel','timeout','pagehide']){
    const h=eventHarness();h.arm();h.report(null);h.advance(5000);const id=h.lastCall().id;
    if(mode==='cancel')h.handlers.cancel();else if(mode==='pagehide')h.handlers.pagehide();else h.advance(60000);
    h.receive({id,result:{structuredContent:{report:fresh}}});h.advance(120000);
    assert.equal(h.messages().length,0);assert.equal(h.timers.size,0);
  }
});
test('event v3 stops on tool denial',()=>{
  const h=eventHarness();h.arm();h.receive({id:h.lastCall().id,error:{code:-1,message:'denied'}});
  h.advance(120000);assert.equal(h.messages().length,0);assert.equal(h.timers.size,0);
  assert.match(h.elements.status.textContent,/rechazada/);
});
