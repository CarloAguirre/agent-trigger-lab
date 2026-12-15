import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createLocalCd} from '../apps/api/dist/modules/local-cd/local-cd.service.js';
import {createLocalCdHandler} from '../apps/api/dist/modules/local-cd/local-cd.http.js';
import {LocalSecurityPolicy} from '../apps/api/dist/security/local-security.policy.js';
test('Connector HTTP uses loopback, dashboard pairing and separate scoped authorization',async t=>{
 const service=createLocalCd();let handler;
 const server=createServer((req,res)=>{if(!handler(req,res)){res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const security=new LocalSecurityPolicy(server.address().port,null,'a'.repeat(64));
 handler=createLocalCdHandler(security,service,()=>{});
 const post=(path,token,body={},headers={})=>fetch(security.origin+'/api/local-cd/'+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',...headers},body:JSON.stringify(body)});
 assert.equal((await post('pair','b'.repeat(64),{repository:'Example/sandbox'})).status,401);
 assert.equal((await post('pair',security.token,{repository:'Example/sandbox'},{origin:security.origin})).status,403);
 const paired=await post('pair',security.token,{repository:'Example/sandbox'});assert.equal(paired.status,200);
 const {key}=await paired.json();assert.notEqual(key,security.token);
 assert.equal((await post('poll',security.token)).status,409);
 assert.equal((await post('poll',key)).status,200);
 const getStatus=token=>fetch(security.origin+'/api/local-cd/status',{headers:{authorization:'Bearer '+token}});
 assert.equal((await getStatus(key)).status,401);
 assert.deepEqual(await (await getStatus(security.token)).json(),{connected:true,repository:'Example/sandbox',busy:false});
 assert.equal((await post('disconnect',key)).status,200);
 assert.equal((await post('poll',key)).status,409);
});

test('Claude connector binds the open workspace privately and separates Desktop CD',async()=>{let time=100;const service=createLocalCd(()=>time),folder=process.platform==='win32'?'C:/repo':'/tmp/repo';const {key}=service.pair('Example/sandbox',folder);assert.equal(service.claudeBinding('Example/sandbox').workspace,folder);assert.throws(()=>service.assertReady('Example/sandbox'));assert.equal(service.status().mode,'CLAUDE');assert.ok(!JSON.stringify(service.status()).includes(folder));assert.throws(()=>service.claudeBinding('Other/repo'));service.poll(key);time+=31000;assert.throws(()=>service.claudeBinding('Example/sandbox'));service.disconnect(key);assert.throws(()=>service.claudeBinding('Example/sandbox'));});

test('Progress is read-only, scoped to current Claude connector and revoked during asynchronous relay',async()=>{const folder=process.platform==='win32'?'C:/repo':'/tmp/repo';let resolveRead;const svc=createLocalCd(Date.now,async(lease,repo,after)=>{assert.equal(repo,'Example/sandbox');return await new Promise(r=>{resolveRead=r})});const desktop=svc.pair('Example/sandbox');await assert.rejects(()=>svc.progress(desktop.key,0));const a=svc.pair('Example/sandbox',folder);await assert.rejects(()=>svc.progress(desktop.key,0));const pending=svc.progress(a.key,0);svc.disconnect(a.key);resolveRead({events:[{seq:1,at:Date.now(),message:'[ACC] Plan'}],cursor:1});await assert.rejects(pending);const b=svc.pair('Example/sandbox',folder);const next=svc.progress(b.key,0);resolveRead({events:[{seq:1,at:Date.now(),message:'[ACC] Plan'}],cursor:1});assert.equal((await next).cursor,1);await assert.rejects(()=>svc.progress(b.key,-1));});
