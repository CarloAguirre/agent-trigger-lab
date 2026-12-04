import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../apps/mcp/src/project-runner.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
function harness(withProbe=true){
 const posted=[],handlers={},timers=new Map();let seq=0;
 const ids=['code','arm','stop','status',...(withProbe?['panel-probe','panel-probe-status']:[])];
 const elements=Object.fromEntries(ids.map(id=>[id,{value:'',addEventListener(type,fn){handlers[id+type]=fn}}]));
 const parent={postMessage(m){posted.push(m)}};
 const window={parent,addEventListener(type,fn){handlers[type]=fn}};
 vm.runInNewContext(source,{window,document:{getElementById:id=>elements[id]||null},setTimeout(fn){const n=++seq;timers.set(n,fn);return n},clearTimeout:n=>timers.delete(n)});
 function response(id,result,error){handlers.message({source:parent,data:{jsonrpc:'2.0',id,result,error}})}
 const click=id=>handlers[id+'click']({isTrusted:true});
 const messages=()=>posted.filter(x=>x.method==='ui/message');
 return {posted,handlers,elements,timers,response,click,messages,init:()=>response(1,{})};
}
test('thread panel opens idle, manual ACK once, separate instance and no automatic activation',()=>{
 const a=harness(),b=harness();a.init();b.init();
 assert.equal(a.messages().length,0);assert.equal(b.messages().length,0);
 a.handlers['panel-probeclick']({isTrusted:false});assert.equal(a.messages().length,0);
 a.click('panel-probe');a.click('panel-probe');assert.equal(a.messages().length,1);assert.equal(b.messages().length,0);
 assert.match(a.messages()[0].params.content[0].text,/ACK-PANEL-V72/);
 assert.equal(a.elements.arm.disabled,true);a.elements.code.value='a'.repeat(64);a.click('arm');
 assert.equal(a.posted.filter(x=>x.method==='tools/call').length,0);
 a.response('conversation-panel-ack',{});assert.match(a.elements['panel-probe-status'].textContent,/Host respondió/);
 assert.equal(a.elements.arm.disabled,false);a.click('panel-probe');assert.equal(a.messages().length,1);
 a.click('arm');assert.equal(a.posted.at(-1).params.name,'control_project_session_v7');assert.equal(a.posted.at(-1).params.arguments.action,'arm');
 assert.equal(b.elements.arm.disabled,false);assert.equal(b.posted.filter(x=>x.method==='tools/call').length,0);
});
test('panel respects rejection, teardown and legacy Runner remains usable',()=>{
 const a=harness();a.init();a.click('panel-probe');a.response('conversation-panel-ack',undefined,{code:-1});assert.match(a.elements['panel-probe-status'].textContent,/rechazó/);assert.equal(a.timers.size,0);
 a.click('panel-probe');assert.equal(a.messages().length,1);
 const b=harness();b.init();b.click('panel-probe');b.handlers.pagehide();b.response('conversation-panel-ack',{});assert.equal(b.timers.size,0);assert.equal(b.elements.arm.disabled,true);
 const c=harness(false);c.init();c.elements.code.value='a'.repeat(64);c.click('arm');assert.equal(c.posted.at(-1).params.arguments.action,'arm');assert.equal(c.messages().length,0);
});
