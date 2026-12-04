import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../apps/mcp/src/taskflow-runner.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
function harness(){
 const posted=[],handlers={},timers=new Map();let seq=0;
 const elements=Object.fromEntries(['code','arm','stop','status'].map(id=>[id,{value:'',addEventListener(type,fn){handlers[id+type]=fn}}]));
 const parent={postMessage(m){posted.push(m)}};
 const window={parent,addEventListener(type,fn){handlers[type]=fn}};
 vm.runInNewContext(source,{window,document:{getElementById:id=>elements[id]},setTimeout(fn){const n=++seq;timers.set(n,fn);return n},clearTimeout:n=>timers.delete(n)});
 function respond(result,error){const req=posted.at(-1);handlers.message({source:parent,data:{jsonrpc:'2.0',id:req.id,result,error}})}
 function advance(){const [id,fn]=timers.entries().next().value;timers.delete(id);fn()}
 function init(){respond({});elements.code.value='a'.repeat(64)}
 function arm(){handlers.armclick({isTrusted:true});respond({structuredContent:{phase:'ACTIVE',repository:'CarloAguirre/agent_lab_test',token:'b'.repeat(64),deadline:Date.now()+600000}})}
 const ready=wbs=>({structuredContent:{phase:'READY',repository:'CarloAguirre/agent_lab_test',wbs,ticket:'c'.repeat(64),expiresAt:Date.now()+600000}});
 return {parent,posted,handlers,elements,timers,respond,advance,init,arm,ready,messages:()=>posted.filter(x=>x.method==='ui/message')};
}
test('v6.10 widget requires explicit arm and sends one message per ready activity, stops on host rejection',()=>{
 const h=harness();h.init();h.handlers.armclick({isTrusted:false});assert.equal(h.messages().length,0);h.arm();
 h.respond(h.ready('T02.001'));assert.equal(h.messages().length,1);assert.match(h.messages()[0].params.content[0].text,/CarloAguirre\/agent_lab_test/);h.respond({});h.advance();h.respond({structuredContent:{phase:'WAITING'}});h.advance();h.respond(h.ready('T02.002'));assert.equal(h.messages().length,2);
 h.respond(undefined,{code:-1});assert.equal(h.posted.at(-1).params.arguments.action,'stop');assert.equal(h.timers.size,0);assert.equal(h.messages().length,2);
});
test('v6.10 widget ignores late reply after Stop and refuses repeated activity',()=>{
 const h=harness();h.init();h.arm();const req=h.posted.at(-1);h.handlers.stopclick();h.handlers.message({source:h.parent,data:{jsonrpc:'2.0',id:req.id,result:h.ready('T02.001')}});assert.equal(h.messages().length,0);assert.equal(h.timers.size,0);
 const j=harness();j.init();j.arm();j.respond(j.ready('T02.001'));j.respond({});j.advance();j.respond(j.ready('T02.001'));assert.equal(j.messages().length,1);assert.equal(j.timers.size,0);
});

test('v6.10.2 widget refuses a repository different from the authorized session',()=>{
 const h=harness();h.init();h.arm();const v=h.ready('T02.001');v.structuredContent.repository='CarloAguirre/agent_test_app';h.respond(v);assert.equal(h.messages().length,0);assert.equal(h.posted.at(-1).params.name,'control_taskflow_session_v6102');assert.equal(h.posted.at(-1).params.arguments.action,'stop');
});
