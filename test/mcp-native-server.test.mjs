import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab as historical} from '../apps/mcp/src/server.mjs';
import {createLab} from '../apps/mcp/dist/main.mjs';
test('Native MCP composition keeps public and admin listeners separate',async t=>{
 assert.equal(historical,createLab);
 const {mcp,admin}=createLab({log:()=>{}});
 await Promise.all([mcp,admin].map(s=>new Promise(r=>s.listen(0,'127.0.0.1',r))));
 t.after(()=>Promise.all([mcp,admin].map(s=>new Promise(r=>s.close(r)))));
 const post=(s,path,body,headers={})=>fetch('http://127.0.0.1:'+s.address().port+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 const rpc=(method,params={})=>({jsonrpc:'2.0',id:1,method,params});
 assert.equal((await post(mcp,'/emit',{status:'PASS'})).status,404);
 assert.equal((await post(admin,'/mcp',rpc('ping'))).status,404);
 assert.equal((await post(admin,'/activity-v68',{action:'start',context:null},{Origin:'https://example.test'})).status,403);
 const list=(await (await post(mcp,'/mcp',rpc('resources/list'))).json()).result.resources;
 assert.equal(list.length,10);
 for(const item of list){const read=(await (await post(mcp,'/mcp',rpc('resources/read',{uri:item.uri}))).json()).result.contents[0];assert.equal(read.uri,item.uri);assert.equal(read.mimeType,item.mimeType);assert.ok(read.text.length>0)}
 const missing=(await (await post(mcp,'/mcp',rpc('resources/read',{uri:'unknown'}))).json()).error;assert.equal(missing.code,-32602);
 const open=(await (await post(mcp,'/mcp',rpc('tools/call',{name:'open_project_workspace_v74',arguments:{}}))).json()).result;assert.deepEqual(open.structuredContent,{workspace:'v74'});
});
