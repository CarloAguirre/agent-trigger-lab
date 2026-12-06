import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readUnifiedWorkspace} from '../apps/mcp/dist/resources/unified-workspace.mjs';
import {unifiedWorkspaceUri} from '../apps/mcp/dist/modules/workspace/unified-tools.mjs';
const id='12345678-1234-1234-1234-123456789abc',viewKey='a'.repeat(64),planningKey='b'.repeat(64),status={launchId:id,projectId:id,phase:'LINKED',version:1,expiresAt:Date.now()+60000,proposalHash:null};
const output={...status,planningKey},meta={unifiedView:{launchId:id,viewKey}};
function harness(preload){
 const html=readUnifiedWorkspace(unifiedWorkspaceUri).contents[0].text,script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const handlers={},posted=[],timers=new Map(),elements={status:{textContent:''},detail:{textContent:''}};let seq=0;
 const parent={postMessage:m=>posted.push(JSON.parse(JSON.stringify(m)))},window={parent,openai:preload,addEventListener:(name,fn)=>handlers[name]=fn};
 runInNewContext(script,{window,document:{getElementById:id=>elements[id]},setTimeout:(fn,ms)=>{const i=++seq;timers.set(i,{fn,ms});return i},clearTimeout:i=>timers.delete(i)});
 const send=(m,source=parent)=>handlers.message({source,data:{jsonrpc:'2.0',...m}});
 const advance=ms=>{for(const [id,t] of [...timers])if(t.ms===ms){timers.delete(id);t.fn()}};
 return {send,advance,posted,elements,timers,handlers,parent,window};
}
test('Workspace hydrates privately from MCP result and polls only after host initialization',()=>{
 const h=harness();assert.equal(h.posted[0].method,'ui/initialize');
 h.send({method:'ui/notifications/tool-result',params:{structuredContent:output,_meta:meta}},{});
 h.advance(5000);assert.equal(h.posted.length,1);
 h.send({id:1,result:{}});h.send({method:'ui/notifications/tool-result',params:{structuredContent:output,_meta:meta}});
 assert.match(h.elements.status.textContent,/Vinculación confirmada/);
 h.advance(5000);const poll=h.posted.at(-1);assert.equal(poll.method,'tools/call');assert.deepEqual(poll.params.arguments,{launchId:id,viewKey});
 assert.ok(!JSON.stringify(h.posted).includes(planningKey));
 h.send({id:poll.id,result:{structuredContent:{...status,phase:'PLAN_VALIDATED',version:2}}});
 assert.equal(h.elements.status.textContent,'Plan validado');
 h.advance(5000);const next=h.posted.at(-1);h.send({id:next.id,result:{isError:true}});
 assert.match(h.elements.status.textContent,/Sesión no disponible/);assert.equal(h.timers.size,0);
 assert.ok(!h.posted.some(m=>m.method==='ui/message'));
});
test('Raw ChatGPT metadata preload and delayed globals hydrate without asking for code; missing metadata fails closed',()=>{
 for(const h of [harness({toolResponseMetadata:meta,toolOutput:output}),harness()]){
  h.send({id:1,result:{}});
  if(!h.elements.status.textContent)h.handlers['openai:set_globals']({detail:{globals:{toolResponseMetadata:meta,toolOutput:output}}});
  assert.equal(h.elements.status.textContent,'Vinculación confirmada');
  h.advance(5000);assert.equal(h.posted.at(-1).params.arguments.viewKey,viewKey);
  h.send({method:'ui/resource-teardown',id:99});assert.equal(h.timers.size,0);
 }
 const missing=harness();missing.send({id:1,result:{}});missing.advance(30000);assert.match(missing.elements.status.textContent,/no entregó la vinculación/);assert.equal(missing.timers.size,0);
});

test('Split host globals, nested canonical results and late RUNNING status hydrate without relinking',()=>{
 const late={...status,phase:'RUNNING',version:4};
 for(const order of ['metadata-first','output-first']){
  const h=harness();h.send({id:1,result:{}});
  const fields=[{toolResponseMetadata:{call_tool_result:{mcp_tool_result:{_meta:meta}}}},{toolOutput:late}];
  if(order==='output-first')fields.reverse();
  h.handlers['openai:set_globals']({detail:{globals:fields[0]}});h.advance(5000);
  assert.ok(!h.posted.some(m=>m.method==='tools/call'));
  h.handlers['openai:set_globals']({detail:{globals:fields[1]}});
  assert.equal(h.elements.status.textContent,'Ejecución registrada');
  h.advance(5000);assert.deepEqual(h.posted.at(-1).params.arguments,{launchId:id,viewKey});
  assert.ok(!JSON.stringify(h.posted).includes(planningKey));
 }
 const h=harness();h.send({id:1,result:{}});h.window.openai={toolResponseMetadata:meta,toolOutput:late};h.advance(250);
 assert.equal(h.elements.status.textContent,'Ejecución registrada');h.advance(5000);assert.equal(h.posted.at(-1).method,'tools/call');
});
test('Missing or mismatched private metadata cannot bind, poll or retry Play',()=>{
 const h=harness({toolResponseMetadata:meta,toolOutput:{...output,launchId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'}});h.send({id:1,result:{}});h.advance(250);h.advance(5000);
 assert.ok(!h.posted.some(m=>m.method==='tools/call'));
 h.advance(30000);assert.match(h.elements.status.textContent,/no entregó la vinculación/);assert.equal(h.timers.size,0);
 h.handlers['openai:set_globals']({detail:{globals:{toolResponseMetadata:meta,toolOutput:output}}});h.advance(5000);assert.ok(!h.posted.some(m=>m.method==='tools/call'));
});
