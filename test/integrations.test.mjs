import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {createIntegrations,chatUrl} from '../src/integrations.mjs';
import {createControl} from '../src/control-server.mjs';
import {createProjects} from '../src/project-workspace.mjs';

const repository='Example/project',sha='a'.repeat(40),branch='feature/work',workflow={id:123,name:'CI',path:'.github/workflows/ci.yml',state:'active'};
function mockGh(args){
 assert.equal(args[0],'api');assert.equal(args.length,2);
 const p=args[1],repo={full_name:repository,private:true,default_branch:branch,permissions:{pull:true,push:true,admin:false}};
 if(p==='user')return {login:'example-user',token:'must-not-leak'};
 if(p.startsWith('user/repos?'))return [repo];
 if(p==='repos/'+repository)return repo;
 if(p==='repos/'+repository+'/branches?per_page=100')return [{name:branch,commit:{sha},protected:true}];
 if(p==='repos/'+repository+'/actions/workflows?per_page=100')return {workflows:[workflow,{id:124,state:'disabled_manually'}]};
 throw Error('Unexpected GitHub read: '+p);
}
const projectId='12345678-1234-1234-1234-123456789abc';
test('v6.5 GitHub reads validate identity and selection without issuing write commands',async t=>{
 const root=mkdtempSync(join(tmpdir(),'v65-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const i=createIntegrations(root,{gh:mockGh});
 const repos=await i.repositories();assert.equal(repos.user.login,'example-user');assert.equal(repos.user.token,undefined);
 assert.equal(repos.repositories[0].name,repository);
 const opts=await i.options(repository);assert.equal(opts.branches[0].protected,true);assert.equal(opts.workflows.length,1);
 await assert.rejects(()=>i.configureGithub(projectId,{repository,branch:'wrong',workflowId:123}));
 await assert.rejects(()=>i.configureGithub(projectId,{repository,branch,workflowId:124}));
 await assert.rejects(()=>i.options('../bad'));
 const saved=await i.configureGithub(projectId,{repository,branch,workflowId:123});
 assert.equal(saved.github.baseSha,sha);assert.equal(saved.github.branchProtected,true);
 assert.equal(createIntegrations(root).get(projectId).github.repository,repository);
 assert.deepEqual(i.get('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),{});
});
test('v6.5 conversation URL association does not authenticate or access chat history',t=>{
 const root=mkdtempSync(join(tmpdir(),'v65-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const i=createIntegrations(root);const url='https://chatgpt.com/g/g-p-example/c/12345678-abcd';
 assert.equal(chatUrl(url),url);
 for(const bad of ['https://chatgpt.com.evil.test/c/12345678-abcd','http://chatgpt.com/c/12345678-abcd','https://chatgpt.com/share/12345678-abcd','https://chatgpt.com/c/12345678-abcd?token=x','https://x@chatgpt.com/c/12345678-abcd'])assert.throws(()=>chatUrl(bad));
 assert.equal(i.configureChat(projectId,{url}).chat.url,url);
 assert.equal(i.configurePstack(projectId,{repository:'Example/pstack',ref:'main'}).chat.url,url);
 assert.throws(()=>i.configureChat(projectId,{url,token:'secret'}));
});
test('v6.5 health checks local MCP and only tunnel to 8787; never claims chat connection',async t=>{
 const root=mkdtempSync(join(tmpdir(),'v65-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const i=createIntegrations(root,{fetchLocal:async url=>({ok:true,json:async()=>url.endsWith('/mcp')?{result:{tools:[{name:'get_repair_v62'}]}}:{tunnels:[{public_url:'https://wrong.example',config:{addr:'http://localhost:8790'}},{public_url:'https://lab.example',config:{addr:'http://localhost:8787'}}]}})});
 const h=await i.health();assert.equal(h.mcpLocal,true);assert.equal(h.tunnelUrl,'https://lab.example/mcp');assert.equal(h.chatCommunication,'NOT_VERIFIED');
});
test('v6.5 local integration endpoints require session and existing project',async t=>{
 const root=mkdtempSync(join(tmpdir(),'v65-http-'));const store=createProjects(root);
 const project=store.save({name:'Synthetic',filename:'sample.xlsx',digest:'a'.repeat(64),parsed:{headerRow:4,activities:[],stages:[],assumptions:[],weekly:[],warnings:[]}});
 const token='a'.repeat(64);const {server,origin}=createControl({token,stateRoot:root,integrationOptions:{gh:mockGh}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{await new Promise(r=>server.close(r));rmSync(root,{recursive:true,force:true})});
 function request(path,{data,auth=true,originHeader=origin}={}){
 return new Promise((resolve,reject)=>{const body=data===undefined?undefined:JSON.stringify(data);
 const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:body?'POST':'GET',headers:{Host:'127.0.0.1:8790',Origin:originHeader,...(auth?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{})}},res=>{let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,raw}))});req.on('error',reject);req.end(body)});
 }
 const base='/api/projects/'+project.id+'/integrations';
 assert.equal((await request(base,{auth:false})).status,401);
 assert.equal((await request(base+'/github',{data:{repository,branch,workflowId:123},originHeader:'https://other.example'})).status,403);
 assert.equal((await request(base+'/repositories')).status,200);
 assert.equal((await request(base+'/github',{data:{repository,branch,workflowId:123}})).status,200);
 assert.equal(JSON.parse((await request(base)).raw).github.baseSha,sha);
 assert.equal((await request('/api/projects/'+projectId+'/integrations')).status,400);
 assert.match((await request('/')).raw,/react\/app.js/);
 assert.match((await request('/legacy')).raw,/Agent Control Center/);
});

test('v9 health accepts complete isolated multi-agent and planning catalog, not a stale or partial MCP',async t=>{
 const root=mkdtempSync(join(tmpdir(),'v9-health-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const expected=['bind_multi_agent_v90','dispatch_multi_agent_activity_v90','get_multi_agent_status_v90','stop_multi_agent_v90','open_project_workspace_v81','get_unified_plan_context_v81','submit_unified_plan_v81'];
 let names=expected,ok=true;
 const i=createIntegrations(root,{mcpMode:'multi-agent',fetchLocal:async url=>({ok,json:async()=>url.endsWith('/mcp')?{result:{tools:names.map(name=>({name}))}}:{tunnels:[]}})});
 assert.equal((await i.health()).mcpLocal,true);
 names=expected.slice(0,-1);assert.equal((await i.health()).mcpLocal,false);
 names=['get_repair_v62'];assert.equal((await i.health()).mcpLocal,false);
 names=[...expected,'start_unified_execution_v81'];assert.equal((await i.health()).mcpLocal,false);
 names=expected;ok=false;assert.equal((await i.health()).mcpLocal,false);
 assert.equal((await i.health()).chatCommunication,'NOT_VERIFIED');
});
