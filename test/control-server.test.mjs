import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createControl} from '../src/control-server.mjs';
const manifest=JSON.parse(readFileSync(new URL('../tasks/checkout-001.json',import.meta.url),'utf8'));
test('v6.3 control isolates local session and only delegates explicitly confirmed operations',async t=>{
 const root=mkdtempSync(join(tmpdir(),'control-test-'));mkdirSync(join(root,'v62'));
 const digest='a'.repeat(64),token='b'.repeat(64),calls=[];
 const stored={task:manifest,phase:'AWAITING_APPROVAL',audit:[],proposal:{hash:digest,changes:[]},sources:{}};
 writeFileSync(join(root,'v62','checkout-001.json'),JSON.stringify(stored));
 const {server,origin}=createControl({token,stateRoot:root,runner:async args=>calls.push(args)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));rmSync(root,{recursive:true,force:true})});
 function req(path,{method='GET',auth=true,host='127.0.0.1:8790',originHeader,body}={}){
 return new Promise((resolve,reject)=>{
 const payload=body===undefined?undefined:JSON.stringify(body);
 const r=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{Host:host,...(auth?{Authorization:'Bearer '+token}:{}),...(originHeader?{Origin:originHeader}:{}),...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{let data='';res.on('data',c=>data+=c);res.on('end',()=>resolve({status:res.statusCode,data,headers:res.headers}))});r.on('error',reject);r.end(payload)
 })}
 const shell=await req('/',{auth:false});assert.equal(shell.status,200);assert.match(shell.data,/Agent Control Center/);assert.match(shell.headers['content-security-policy'],/frame-ancestors 'none'/);
 assert.equal((await req('/api/tasks',{auth:false})).status,401);
 assert.equal((await req('/api/tasks',{host:'public.example'})).status,403);
 assert.equal((await req('/api/tasks',{originHeader:'https://public.example'})).status,403);
 assert.equal((await req('/mcp')).status,404);
 assert.equal((await req('/api/tasks')).status,200);
 const detail=JSON.parse((await req('/api/tasks/checkout-001')).data);assert.equal(detail.proposalHash,digest);
 const apply='/api/tasks/checkout-001/apply';
 assert.equal((await req(apply,{method:'POST',body:{digest,confirmed:true}})).status,403);
 for(const body of [{digest,confirmed:false},{digest:'c'.repeat(64),confirmed:true},{digest,confirmed:true,extra:1}]){
 assert.ok((await req(apply,{method:'POST',originHeader:origin,body})).status>=400);
 }
 assert.equal(calls.length,0);
 assert.equal((await req(apply,{method:'POST',originHeader:origin,body:{digest,confirmed:true}})).status,200);
 assert.deepEqual(calls,[['apply','checkout-001',digest,'--approve']]);
 assert.equal((await req('/api/tasks/checkout-001/shell',{method:'POST',originHeader:origin,body:{}})).status,400);
});

test('v6.3 browser script parses',()=>{execFileSync(process.execPath,['--check',fileURLToPath(new URL('../control/app.js',import.meta.url))]);});
