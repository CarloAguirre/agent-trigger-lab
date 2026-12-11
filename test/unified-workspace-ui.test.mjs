import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readUnifiedWorkspace} from '../apps/mcp/dist/resources/unified-workspace.mjs';
import {unifiedWorkspaceUri,unifiedExecutionUri} from '../apps/mcp/dist/modules/workspace/unified-tools.mjs';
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

function executionHarness(){
 const html=readUnifiedWorkspace(unifiedExecutionUri,true).contents[0].text,script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const handlers={},posted=[],timers=new Map(),click={};
 const elements=Object.fromEntries(['status','detail','roadmap','stop','heading','progress'].map(id=>[id,{textContent:'',disabled:true,addEventListener(n,fn){click[n]=fn},querySelectorAll(){return []},replaceChildren(){}}]));
 let seq=0;const parent={postMessage:m=>posted.push(JSON.parse(JSON.stringify(m)))},window={parent,addEventListener:(name,fn)=>handlers[name]=fn};
 runInNewContext(script,{window,document:{getElementById:id=>elements[id],createElement:()=>({append(){},dataset:{}})},setTimeout:(fn,ms)=>{const i=++seq;timers.set(i,{fn,ms});return i},clearTimeout:i=>timers.delete(i)});
 const send=m=>handlers.message({source:parent,data:{jsonrpc:'2.0',...m}});
 const advance=ms=>{for(const [i,t] of [...timers])if(t.ms===ms){timers.delete(i);t.fn()}};
 const running={...status,phase:'RUNNING',version:2,expiresAt:Date.now()+600000};
 send({id:1,result:{}});send({method:'ui/notifications/tool-result',params:{structuredContent:running,_meta:meta}});
 advance(5000);const poll=posted.at(-1);
 send({id:poll.id,result:{structuredContent:running,_meta:{unifiedExecution:{readyActivityId:'beta'}}}});
 const claim=posted.at(-1);assert.equal(claim.params.name,'claim_unified_panel_activity_v81');assert.deepEqual(claim.params.arguments,{launchId:id,viewKey,activityId:'beta'});
 const delivery={phase:'READY',launchId:id,activityId:'beta'},a={repository:'Example/sandbox',branch:'experiment/project-'+id,base:'c'.repeat(40),activityId:'beta',wbs:'T02',expiresAt:Date.now()+600000,paths:['src/beta.ts'],objective:'Implement second task',acceptance:['CI'],validation:'CI and CD',principles:['prove-it-works'],blockers:[]};
 function deliver(overrides={}){send({id:claim.id,result:{structuredContent:delivery,_meta:{unifiedDelivery:{...a,...overrides}}}});return posted.at(-1)}
 function stopReply(){const stop=posted.at(-1);assert.equal(stop.params.name,'stop_unified_execution_v81');send({id:stop.id,result:{structuredContent:{phase:'STOPPED'}}})}
 return {send,advance,posted,timers,elements,click,claim,deliver,stopReply,running};
}
test('r4 panel claims announced work before continuation, excludes private capabilities, accepts an empty correlated ack and never repeats an activity',()=>{
 const h=executionHarness();assert.ok(!h.posted.some(m=>m.method==='ui/message'));
 const message=h.deliver();assert.equal(message.method,'ui/message');
 const body=JSON.stringify(message);for(const s of [viewKey,planningKey,'viewKey','planningKey'])assert.ok(!body.includes(s));
 assert.match(body,/src\/beta.ts/);assert.match(body,/Example\/sandbox/);assert.ok(body.includes('c'.repeat(40)));
 h.send({id:message.id});h.advance(5000);const poll=h.posted.at(-1);assert.equal(poll.params.name,'get_unified_workspace_status_v81');
 h.send({id:poll.id,result:{structuredContent:h.running,_meta:{unifiedExecution:{readyActivityId:'beta'}}}});
 assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);assert.equal(h.posted.filter(m=>m.params?.name==='claim_unified_panel_activity_v81').length,1);
 h.send({method:'ui/resource-teardown',id:99});assert.equal(h.timers.size,0);
});
test('r4 preserves distinct rejection and timeout reasons, including when revocation is confirmed',()=>{
 for(const kind of ['CLAIM_REJECTED','CLAIM_TIMEOUT','CLAIM_INVALID','CONTINUATION_REJECTED','CONTINUATION_TIMEOUT','STOP_MANUAL']){
  const h=executionHarness();
  if(kind==='CLAIM_REJECTED')h.send({id:h.claim.id,error:{code:-32601}});
  else if(kind==='CLAIM_TIMEOUT')h.advance(30000);
  else if(kind==='CLAIM_INVALID')h.deliver({branch:'main'});
  else if(kind==='STOP_MANUAL')h.click.click({isTrusted:true});
  else{const m=h.deliver();if(kind==='CONTINUATION_REJECTED')h.send({id:m.id,error:{code:-1}});else h.advance(30000)}
  h.stopReply();assert.match(h.elements.status.textContent,new RegExp(kind));assert.match(h.elements.status.textContent,/Sesión detenida/);assert.equal(h.timers.size,0);
  assert.equal(h.posted.filter(m=>m.params?.name==='claim_unified_panel_activity_v81').length,1);
  assert.equal(h.posted.filter(m=>m.method==='ui/message').length,kind.startsWith('CONTINUATION')?1:0);
 }
});
