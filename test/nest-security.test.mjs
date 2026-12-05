import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {createNestControl} from '../apps/api/dist/nest/bootstrap.js';
import {LocalSessionGuard} from '../apps/api/dist/nest/security/local-session.guard.js';
import {ProjectsService} from '../apps/api/dist/nest/modules/projects/projects.service.js';
import {WEB_ORIGIN} from '@agent/contracts';

test('native Nest listener protects controllers and legacy surface with local security policy',async t=>{
 const root=mkdtempSync(join(tmpdir(),'nest-security-'));
 const manifest=JSON.parse(readFileSync(new URL('../tasks/checkout-001.json',import.meta.url),'utf8'));
 const digest='a'.repeat(64),token='b'.repeat(64),calls=[];
 mkdirSync(join(root,'v62'));
 writeFileSync(join(root,'v62','checkout-001.json'),JSON.stringify({task:manifest,phase:'AWAITING_APPROVAL',audit:[],proposal:{hash:digest,changes:[]},sources:{}}));
 const {server,app,origin}=await createNestControl({stateRoot:root,token,runner:async args=>calls.push(args)});
 assert.equal(server,app.getHttpServer());assert.equal(server.requestTimeout,150000);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await app.close();rmSync(root,{recursive:true,force:true});});
 const guard=app.get(LocalSessionGuard);
 const ctx=headers=>({switchToHttp:()=>({getRequest:()=>({headers,method:'GET',url:'/api/projects'})})});
 assert.throws(()=>guard.canActivate(ctx({host:'127.0.0.1:3000'})),e=>e.getStatus()===401);
 assert.equal(guard.canActivate(ctx({host:'127.0.0.1:3000',authorization:'Bearer '+token})),true);
 function req(path,{method='GET',auth=token,host='127.0.0.1:3000',originHeader,body,headers={}}={}){
  return new Promise((resolve,reject)=>{
   const payload=body===undefined?undefined:JSON.stringify(body);
   const r=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{Host:host,...(auth?{Authorization:'Bearer '+auth}:{}),...(originHeader?{Origin:originHeader}:{}),...(payload===undefined?{}:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}),...headers}},res=>{
    let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,raw,headers:res.headers}));
   });r.on('error',reject);r.end(payload);
  });
 }
 for(const path of ['/api/projects','/api/tasks','/api/unknown']){
  assert.equal((await req(path,{auth:null})).status,401);
  assert.equal((await req(path,{auth:'x'.repeat(64)})).status,401);
  assert.equal((await req(path,{host:'evil.example',headers:{'X-Forwarded-Host':'127.0.0.1:3000'}})).status,403);
  assert.equal((await req(path,{originHeader:'https://evil.example'})).status,403);
 }
 for(const path of ['/','/legacy','/react/app.js']){
  const r=await req(path,{auth:null});assert.equal(r.status,200,path);
  assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.headers['x-frame-options'],'DENY');assert.match(r.headers['content-security-policy'],/frame-ancestors 'none'/);
  assert.equal(r.headers['x-powered-by'],undefined);
  assert.equal((await req(path,{host:'evil.example',auth:null})).status,403);
 }
 for(const path of ['/api/projects/','/API/projects','/api/projects?x=1','/api/projects%2f','/mcp']){
  assert.equal((await req(path)).status,404,path);
 }
 assert.equal((await req('/api/projects',{method:'HEAD'})).status,404);
 const service=app.get(ProjectsService);const original=service.list.bind(service);let reads=0;
 service.list=()=>{reads++;return original();};
 const listed=await req('/api/projects',{originHeader:WEB_ORIGIN});assert.equal(listed.status,200);assert.deepEqual(JSON.parse(listed.raw),{projects:[]});assert.equal(reads,1);
 assert.equal(listed.headers['access-control-allow-origin'],undefined);
 service.list=()=>{throw Error('private fixture secret');};
 const error=await req('/api/projects');assert.equal(error.status,500);assert.deepEqual(JSON.parse(error.raw),{error:'Internal server error'});
 service.list=original;
 const apply='/api/tasks/checkout-001/apply';
 assert.equal((await req(apply,{method:'POST',body:{digest,confirmed:true}})).status,403);
 assert.equal((await req(apply,{method:'POST',originHeader:origin,body:{digest,confirmed:false}})).status,400);
 assert.equal(calls.length,0);
 assert.equal((await req(apply,{method:'POST',originHeader:origin,body:{digest,confirmed:true}})).status,200);
 assert.deepEqual(calls,[['apply','checkout-001',digest,'--approve']]);
});

test('native Nest compatibility handler cannot fall back to migrated project operations',async t=>{
 const root=mkdtempSync(join(tmpdir(),'nest-compat-'));
 const {createControlHandler}=await import('../apps/api/src/control-server.mjs');
 const compat=createControlHandler({stateRoot:root,token:'c'.repeat(64),port:3000,webOrigin:WEB_ORIGIN,compatibilityOnly:true,projectStore:{list:()=>{throw Error('must not run');},get:()=>{throw Error('must not run');}}});
 const server=http.createServer(compat.handle);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));compat.close();rmSync(root,{recursive:true,force:true});});
 const status=path=>new Promise((resolve,reject)=>{const r=http.request({hostname:'127.0.0.1',port:server.address().port,path,headers:{Host:'127.0.0.1:3000',Authorization:'Bearer '+'c'.repeat(64)}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});r.on('error',reject);r.end();});
 assert.equal(await status('/api/projects'),404);
 assert.equal(await status('/api/projects/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/runner'),405);
});
