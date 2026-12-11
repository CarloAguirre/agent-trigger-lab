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

function executionHarness({capabilities={message:{text:{}},experimental:{'openai/message':{}}},probeReply=true,legacy}={}){
 const html=readUnifiedWorkspace(unifiedExecutionUri,true).contents[0].text,script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const handlers={},posted=[],timers=new Map(),click={};
 const elements=Object.fromEntries(['status','detail','roadmap','stop','heading','progress'].map(id=>[id,{textContent:'',disabled:true,addEventListener(n,fn){click[n]=fn},querySelectorAll(){return []},replaceChildren(){}}]));
 let seq=0;const parent={postMessage:m=>posted.push(JSON.parse(JSON.stringify(m)))},window={parent,...(legacy?{openai:{sendFollowUpMessage:legacy}}:{}),addEventListener:(name,fn)=>handlers[name]=fn};
 runInNewContext(script,{window,document:{getElementById:id=>elements[id],createElement:()=>({append(){},dataset:{}})},setTimeout:(fn,ms)=>{const i=++seq;timers.set(i,{fn,ms});return i},clearTimeout:i=>timers.delete(i)});
 const send=m=>handlers.message({source:parent,data:{jsonrpc:'2.0',...m}});
 const advance=ms=>{for(const [i,t] of [...timers])if(t.ms===ms){timers.delete(i);t.fn()}};
 const running={...status,phase:'RUNNING',version:2,expiresAt:Date.now()+600000};
 send({id:1,result:{hostCapabilities:capabilities}});send({method:'ui/notifications/tool-result',params:{structuredContent:running,_meta:meta}});
 const probe=posted.at(-1);
 if(!probeReply)return {send,advance,posted,timers,elements,probe};
 assert.equal(probe.params.name,'claim_unified_panel_activity_v81');assert.deepEqual(probe.params.arguments,{launchId:id,viewKey,activityId:id});
 assert.ok(!posted.some(m=>m.method==='ui/message'));
 send({id:probe.id,result:{structuredContent:{phase:'PANEL_READY',launchId:id}}});
 advance(5000);const poll=posted.at(-1);
 send({id:poll.id,result:{structuredContent:running,_meta:{unifiedExecution:{readyActivityId:'beta'}}}});
 const claim=posted.at(-1);assert.equal(claim.params.name,'claim_unified_panel_activity_v81');assert.deepEqual(claim.params.arguments,{launchId:id,viewKey,activityId:'beta'});
 const delivery={phase:'OFFERED',launchId:id,activityId:'beta',expiresAt:Date.now()+600000},code='c'.repeat(64);
 function deliver(overrides={}){send({id:claim.id,result:{structuredContent:{...delivery,...overrides},_meta:{unifiedOffer:{code}}}});return posted.at(-1)}
 function stopReply(){const stop=posted.at(-1);assert.equal(stop.params.name,'stop_unified_execution_v81');send({id:stop.id,result:{structuredContent:{phase:'STOPPED'}}})}
 return {send,advance,posted,timers,elements,click,claim,deliver,stopReply,running};
}
test('r9 panel claims announced work before continuation, excludes private capabilities, accepts an empty correlated ack and never repeats an activity',()=>{
 const h=executionHarness();assert.ok(!h.posted.some(m=>m.method==='ui/message'));
 const message=h.deliver();assert.equal(message.method,'ui/message');assert.deepEqual(Object.keys(message.params).sort(),['content','role']);assert.equal(message.params.role,'user');assert.equal(message.params.content.length,1);assert.equal(message.params.content[0].type,'text');
 const body=JSON.stringify(message);for(const s of [viewKey,planningKey,'viewKey'])assert.ok(!body.includes(s));
 assert.match(body,/get_unified_next_activity_v81/);assert.ok(body.includes('c'.repeat(64)));
 h.send({id:message.id});h.advance(5000);const poll=h.posted.at(-1);assert.equal(poll.params.name,'get_unified_workspace_status_v81');
 h.send({id:poll.id,result:{structuredContent:h.running,_meta:{unifiedExecution:{readyActivityId:'beta',delivery:{activityId:'beta',phase:'CLAIMED'}}}}});
 assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);assert.equal(h.posted.filter(m=>m.params?.name==='claim_unified_panel_activity_v81'&&m.params.arguments.activityId!==id).length,1);
 h.send({method:'ui/resource-teardown',id:99});assert.equal(h.timers.size,0);
});
test('r9 preserves distinct rejection and timeout reasons, including when revocation is confirmed',()=>{
 for(const kind of ['CLAIM_REJECTED','CLAIM_TIMEOUT','CLAIM_INVALID','CONTINUATION_REJECTED','CONTINUATION_TIMEOUT','MODEL_RECEIPT_TIMEOUT','STOP_MANUAL']){
  const h=executionHarness();
  if(kind==='CLAIM_REJECTED')h.send({id:h.claim.id,error:{code:-32601}});
  else if(kind==='CLAIM_TIMEOUT')h.advance(30000);
  else if(kind==='CLAIM_INVALID')h.deliver({launchId:'wrong-launch'});
  else if(kind==='STOP_MANUAL')h.click.click({isTrusted:true});
  else{const m=h.deliver();if(kind==='CONTINUATION_REJECTED')h.send({id:m.id,error:{code:-32602,message:'Invalid params; secret '+viewKey}});else if(kind==='CONTINUATION_TIMEOUT')h.advance(30000);else{h.send({id:m.id,result:{}});h.advance(90000)}}
  h.stopReply();assert.match(h.elements.status.textContent,new RegExp(kind));assert.match(h.elements.status.textContent,/Sesión detenida/);assert.equal(h.timers.size,0);
  if(kind==='CONTINUATION_REJECTED'){assert.match(h.elements.status.textContent,/-32602/);assert.match(h.elements.status.textContent,/parámetros rechazados/);assert.ok(!h.elements.status.textContent.includes(viewKey))}
  assert.equal(h.posted.filter(m=>m.params?.name==='claim_unified_panel_activity_v81'&&m.params.arguments.activityId!==id).length,1);
  assert.equal(h.posted.filter(m=>m.method==='ui/message').length,(kind.startsWith('CONTINUATION')||kind==='MODEL_RECEIPT_TIMEOUT')?1:0);
 }
});

test('r9 fails closed on rejected or timed-out private preflight before any activity can be claimed',()=>{
 for(const kind of ['PREFLIGHT_REJECTED','PREFLIGHT_TIMEOUT']){
  const h=executionHarness({capabilities:{},probeReply:false});
  if(kind==='PREFLIGHT_REJECTED')h.send({id:h.probe.id,error:{code:-32601}});
  if(kind==='PREFLIGHT_TIMEOUT')h.advance(15000);
  const stop=h.posted.at(-1);assert.equal(stop.params.name,'stop_unified_execution_v81');
  h.send({id:stop.id,result:{structuredContent:{phase:'STOPPED'}}});
  assert.match(h.elements.status.textContent,new RegExp(kind));assert.equal(h.timers.size,0);
  assert.ok(!h.posted.some(m=>m.method==='ui/message'||m.params?.name==='get_unified_workspace_status_v81'));
 }
});
test('r9 always uses the known standard transport even if the host offers legacy and experimental extensions',()=>{
 for(const capabilities of [{},{message:{text:{}},experimental:{'openai/message':{}}}]){
  let legacyCalls=0;
  const h=executionHarness({capabilities,legacy:()=>{legacyCalls++}});
  const message=h.deliver();
  assert.equal(message.method,'ui/message');assert.deepEqual(Object.keys(message.params).sort(),['content','role']);
  assert.equal(legacyCalls,0);
  h.send({id:message.id,result:{isError:true,content:[{type:'text',text:'Host busy; turn already running; '+viewKey}]}});
  h.stopReply();assert.match(h.elements.status.textContent,/isError/);assert.match(h.elements.status.textContent,/turno ocupado/);
  assert.ok(!h.elements.status.textContent.includes(viewKey));assert.equal(legacyCalls,0);
  assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);
 }
});
test('r9 a host acknowledgment alone does not prove receipt; poll while awaiting the model and never send a duplicate',()=>{
 const h=executionHarness(),message=h.deliver();
 h.send({id:message.id,result:{}});h.advance(5000);const poll=h.posted.at(-1);
 assert.equal(poll.params.name,'get_unified_workspace_status_v81');
 h.send({id:poll.id,result:{structuredContent:h.running,_meta:{unifiedExecution:{readyActivityId:null,delivery:{activityId:'beta',phase:'OFFERED'}}}}});
 assert.equal(h.posted.filter(m=>m.method==='ui/message').length,1);
 h.advance(90000);h.stopReply();assert.match(h.elements.status.textContent,/MODEL_RECEIPT_TIMEOUT/);
});
test('r9 does not poll or start another RPC until the correlated ui/message response; then confirms receipt and advances',()=>{
 const h=executionHarness(),message=h.deliver(),before=h.posted.length;
 h.advance(5000);h.advance(5000);assert.equal(h.posted.length,before);
 h.send({id:message.id+99,result:{}});h.advance(5000);assert.equal(h.posted.length,before);
 h.send({id:message.id,result:{}});h.advance(5000);const poll=h.posted.at(-1);
 assert.equal(poll.params.name,'get_unified_workspace_status_v81');
 h.send({id:poll.id,result:{structuredContent:h.running,_meta:{unifiedExecution:{readyActivityId:'gamma',delivery:{activityId:'beta',phase:'CLAIMED'}}}}});
 const next=h.posted.at(-1);assert.equal(next.params.name,'claim_unified_panel_activity_v81');assert.equal(next.params.arguments.activityId,'gamma');
 assert.ok(![...h.timers.values()].some(t=>t.ms===90000));
 h.send({method:'ui/resource-teardown',id:99});assert.equal(h.timers.size,0);
});

test('r9 retries only the exact composer pre-send failure, after authenticated status, using the same offer and fresh correlation ID',()=>{
 const h=executionHarness(),first=h.deliver();
 const error={code:-32000,message:'The composer is unavailable'};
 h.send({id:first.id,error});assert.match(h.elements.status.textContent,/Compositor no disponible/);
 const count=()=>h.posted.filter(m=>m.method==='ui/message').length;
 assert.equal(count(),1);
 h.advance(5000);const poll=h.posted.at(-1);assert.equal(poll.params.name,'get_unified_workspace_status_v81');assert.equal(count(),1);
 h.send({id:poll.id,result:{structuredContent:h.running,_meta:{unifiedExecution:{readyActivityId:null,delivery:{activityId:'beta',phase:'OFFERED'}}}}});
 const second=h.posted.at(-1);assert.equal(second.method,'ui/message');assert.notEqual(second.id,first.id);assert.deepEqual(second.params,first.params);
 h.send({id:first.id,error});assert.equal(count(),2);
 h.send({id:second.id,error});h.advance(5000);assert.equal(count(),2);
 h.advance(10000);const p=h.posted.at(-1);assert.equal(p.params.name,'get_unified_workspace_status_v81');
 h.send({id:p.id,result:{structuredContent:h.running,_meta:{unifiedExecution:{readyActivityId:null,delivery:{activityId:'beta',phase:'OFFERED'}}}}});
 const third=h.posted.at(-1);assert.equal(third.method,'ui/message');assert.deepEqual(third.params,first.params);
 h.send({id:third.id,result:{}});h.advance(5000);const q=h.posted.at(-1);
 h.send({id:q.id,result:{structuredContent:h.running,_meta:{unifiedExecution:{readyActivityId:null,delivery:{activityId:'beta',phase:'CLAIMED'}}}}});
 assert.equal(count(),3);assert.equal(h.posted.filter(m=>m.params?.name==='claim_unified_panel_activity_v81'&&m.params.arguments.activityId!==id).length,1);
 h.send({method:'ui/resource-teardown',id:99});assert.equal(h.timers.size,0);
});
test('r9 never retries generic host rejection, missing or changed offer, claimed work, expiry or Stop',()=>{
 const error={code:-32000,message:'The composer is unavailable'};
 for(const scenario of ['generic','other-code','missing','different','claimed','expired','paused','stop']){
  const h=executionHarness(),m=h.deliver();
  h.send({id:m.id,error:scenario==='generic'?{code:-32000,message:'Server error'}:scenario==='other-code'?{code:-32603,message:error.message}:error});
  if(scenario==='generic'||scenario==='other-code'){h.stopReply();assert.match(h.elements.status.textContent,/CONTINUATION_REJECTED/)}
  else if(scenario==='stop'){h.click.click({isTrusted:true});h.stopReply()}
  else{
   h.advance(5000);const poll=h.posted.at(-1);assert.equal(poll.params.name,'get_unified_workspace_status_v81');
   const delivery=scenario==='missing'?null:{activityId:scenario==='different'?'other':'beta',phase:scenario==='claimed'?'CLAIMED':scenario==='expired'?'EXPIRED':'OFFERED'};
   h.send({id:poll.id,result:{structuredContent:scenario==='paused'?{...h.running,phase:'PAUSED'}:h.running,_meta:{unifiedExecution:{readyActivityId:null,delivery}}}});
   if(scenario==='claimed'){h.send({method:'ui/resource-teardown',id:99})}else h.stopReply();
  }
  assert.equal(h.posted.filter(x=>x.method==='ui/message').length,1);assert.equal(h.timers.size,0);
 }
});
test('r9 persistent composer failure exhausts a bounded retry schedule, without minting another offer',()=>{
 const h=executionHarness(),first=h.deliver();
 let m=first;const error={code:-32000,message:'The composer is unavailable'};
 for(const delay of [5000,10000,15000,20000,20000]){
  h.send({id:m.id,error});h.advance(delay);const poll=h.posted.at(-1);assert.equal(poll.params.name,'get_unified_workspace_status_v81');
  h.send({id:poll.id,result:{structuredContent:h.running,_meta:{unifiedExecution:{readyActivityId:null,delivery:{activityId:'beta',phase:'OFFERED'}}}}});
  m=h.posted.at(-1);assert.equal(m.method,'ui/message');assert.deepEqual(m.params,first.params);
 }
 h.send({id:m.id,error});h.stopReply();assert.match(h.elements.status.textContent,/COMPOSER_UNAVAILABLE/);assert.match(h.elements.status.textContent,/The composer is unavailable/);
 assert.equal(h.posted.filter(x=>x.method==='ui/message').length,6);assert.equal(h.posted.filter(x=>x.params?.name==='claim_unified_panel_activity_v81'&&x.params.arguments.activityId!==id).length,1);assert.equal(h.timers.size,0);
});
