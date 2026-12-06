import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WEB_ORIGIN,PORTS,isProjectImportRequest,isGithubConfigRequest,isChatConfigRequest,isPstackConfigRequest} from '@agent/contracts';
import {createControl} from '../apps/api/src/control-server.mjs';
import {createProjects} from '../apps/api/src/project-workspace.mjs';
import {createLab} from '../apps/mcp/src/server.mjs';
test('v6.5.1 shared contract validators reject extra fields and unsafe paths',()=>{
 assert.equal(PORTS.web,5173);assert.equal(PORTS.api,3000);assert.equal(PORTS.mcp,8787);
 const input={name:'Test',filename:'sample.xlsx',base64:'eA=='};
 assert.equal(isProjectImportRequest(input),true);
 assert.equal(isProjectImportRequest({...input,filename:'../sample.xlsx'}),false);
 assert.equal(isProjectImportRequest({...input,extra:true}),false);
 assert.equal(isGithubConfigRequest({repository:'a/b',branch:'main',workflowId:1}),true);
 assert.equal(isGithubConfigRequest({repository:'a/b',branch:'main',workflowId:0}),false);
 assert.equal(isChatConfigRequest({url:'https://chatgpt.com/c/example-123',token:'secret'}),false);
 assert.equal(isPstackConfigRequest({repository:'a/b',ref:'main'}),true);
 assert.equal(typeof createLab,'function');
});
test('v6.5.1 split API permits only configured local origins with bearer session',async t=>{
 const root=mkdtempSync(join(tmpdir(),'monorepo-'));
 const project=createProjects(root).save({name:'Synthetic',filename:'sample.xlsx',digest:'a'.repeat(64),parsed:{headerRow:4,activities:[],stages:[],assumptions:[],weekly:[],warnings:[]}});
 const token='b'.repeat(64);
 assert.throws(()=>createControl({webOrigin:'https://public.example'}));
 const {server}=createControl({port:3000,webOrigin:WEB_ORIGIN,token,stateRoot:root});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));rmSync(root,{recursive:true,force:true})});
 function request(path,{data,auth=true,origin=WEB_ORIGIN,host='127.0.0.1:3000'}={}){
 return new Promise((resolve,reject)=>{const body=data===undefined?undefined:JSON.stringify(data);
 const headers={Host:host,...(origin?{Origin:origin}:{}),...(auth?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{})};
 const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:body?'POST':'GET',headers},res=>{let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,raw,headers:res.headers}));});req.on('error',reject);req.end(body);
 });
 }
 const path='/api/projects/'+project.id+'/integrations/chat',data={url:'https://chatgpt.com/c/12345678-abcd'};
 assert.equal((await request('/api/projects',{auth:false})).status,401);
 assert.equal((await request('/api/projects',{host:'evil.example'})).status,403);
 assert.equal((await request('/api/projects',{origin:'https://evil.example'})).status,403);
 assert.equal((await request(path,{data,auth:false})).status,401);
 assert.equal((await request(path,{data,origin:null})).status,403);
 assert.equal((await request(path,{data,origin:'https://evil.example'})).status,403);
 assert.equal((await request(path,{data})).status,200);
 assert.equal(JSON.parse((await request('/api/projects/'+project.id+'/integrations')).raw).chat.url,data.url);
 const projects=await request('/api/projects');assert.equal(projects.status,200);assert.equal(projects.headers['access-control-allow-origin'],undefined);assert.ok(!projects.raw.includes(token));
 const shell=await request('/',{auth:false});assert.ok(!shell.raw.includes(token));
 assert.equal((await request('/api/session',{auth:false})).status,401);
 assert.equal((await request('/mcp')).status,404);
});

test('v6.5.1 Vite serves independent React shell and proxies authenticated API without rewriting Origin',async t=>{
 const {createServer}=await import('vite');
 const {createServer:netServer}=await import('node:net');
 const {fileURLToPath}=await import('node:url');
 async function freePort(){const s=netServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});const p=s.address().port;await new Promise(r=>s.close(r));return p}
 const root=mkdtempSync(join(tmpdir(),'monorepo-proxy-'));const apiPort=await freePort(),webPort=await freePort(),token='d'.repeat(64);
 const {server}=createControl({port:apiPort,webOrigin:WEB_ORIGIN,token,stateRoot:root});
 await new Promise((r,j)=>{server.once('error',j);server.listen(apiPort,'127.0.0.1',r)});
 let vite;
 t.after(async()=>{if(vite)await vite.close();await new Promise(r=>server.close(r));rmSync(root,{recursive:true,force:true})});
 const webRoot=fileURLToPath(new URL('../apps/web/',import.meta.url));
 const config=(await import('../apps/web/vite.config.mjs')).default;
 const proxy=Object.fromEntries(Object.entries(config.server.proxy).map(([k,v])=>[k,{...v,target:'http://127.0.0.1:'+apiPort}]));
 // This test checks HTTP routing, not dependency prebundling. Do not start a background scan that can race server teardown.
 vite=await createServer({...config,configFile:false,root:webRoot,optimizeDeps:{noDiscovery:true,include:[]},server:{...config.server,port:webPort,proxy,hmr:false,watch:null}});
 await vite.listen();
 const origin='http://127.0.0.1:'+webPort;
 const shell=await fetch(origin+'/');assert.equal(shell.status,200);const html=await shell.text();assert.match(html,/src\/entry.tsx/);assert.ok(!html.includes(token));
 assert.equal((await fetch(origin+'/api/projects')).status,401);
 const ok=await fetch(origin+'/api/projects',{headers:{Authorization:'Bearer '+token,Origin:WEB_ORIGIN}});assert.equal(ok.status,200);assert.deepEqual(await ok.json(),{projects:[]});
 assert.equal((await fetch(origin+'/api/projects',{headers:{Authorization:'Bearer '+token,Origin:'https://external.example'}})).status,403);
 const legacy=await fetch(origin+'/legacy');assert.equal(legacy.status,200);assert.match(await legacy.text(),/Agent Control Center/);
});
