import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable,Writable} from 'node:stream';
import {createClaudeProbeBridge,runStdio} from '../scripts/claude-probe-stdio.mjs';
const uri='ui://widget/acc-host-probe-v91.html',rpc=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
test('Claude local stdio diagnostic filters catalog and refuses all execution or administrative operations',async()=>{
 const seen=[];
 const bridge=createClaudeProbeBridge(async(url,options)=>{
  assert.equal(url,'http://127.0.0.1:8787/mcp');assert.equal(options.redirect,'error');const m=JSON.parse(options.body);seen.push(m);
  return new Response(JSON.stringify({jsonrpc:'2.0',id:m.id,result:m.method==='tools/list'?{tools:[{name:'bind_multi_agent_v90'},{name:'open_acc_host_probe_v91'},{name:'submit_unified_plan_v81'}]}:m.method==='resources/list'?{resources:[{uri},{uri:'ui://widget/acc-multi-agent-v90-r1.html'}]}:{serverInfo:{name:'acc'},capabilities:{tools:{},resources:{}}}}));
 });
 assert.deepEqual((await bridge(rpc(1,'tools/list'))).result.tools,[{name:'open_acc_host_probe_v91'}]);
 assert.deepEqual((await bridge(rpc(2,'resources/list'))).result.resources,[{uri}]);
 for(const name of ['bind_multi_agent_v90','get_multi_agent_activity_v90','submit_unified_plan_v81','stop_multi_agent_v90'])assert.equal((await bridge(rpc(3,'tools/call',{name}))).error.code,-32602);
 assert.equal((await bridge(rpc(4,'resources/read',{uri:'http://127.0.0.1:8788/multi-agent-v90'}))).error.code,-32602);
 assert.equal((await bridge(rpc(5,'initialize'))).result.serverInfo.name,'acc-claude-probe');
 assert.equal(await bridge({jsonrpc:'2.0',method:'notifications/initialized'}),null);
 assert.equal(seen.length,3);
});
test('Stdio output contains only newline-delimited JSON-RPC, no debug output or credentials',async()=>{
 const writes=[];const input=Readable.from(['not json\n',JSON.stringify(rpc(1,'ping'))+'\n',JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n']);
 const output=new Writable({write(chunk,encoding,callback){writes.push(chunk.toString());callback()}});
 await runStdio(input,output,async m=>m.id===undefined?null:{jsonrpc:'2.0',id:m.id,result:{}});
 const lines=writes.join('').trim().split('\n').map(JSON.parse);assert.equal(lines.length,2);assert.equal(lines[0].error.code,-32700);assert.equal(lines[1].id,1);
});
