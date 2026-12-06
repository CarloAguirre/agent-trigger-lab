import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createControlHandler} from '../apps/api/src/control-server.mjs';

const manifest=JSON.parse(readFileSync(new URL('../tasks/checkout-001.json',import.meta.url),'utf8'));
const token='a'.repeat(64),digest='b'.repeat(64),origin='http://127.0.0.1:3000';
function deferred(){let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject}}
function fixture(t,runner){
 const root=mkdtempSync(join(tmpdir(),'acc-legacy-drain-'));mkdirSync(join(root,'v62'));
 writeFileSync(join(root,'v62','checkout-001.json'),JSON.stringify({task:manifest,phase:'AWAITING_APPROVAL',audit:[],proposal:{hash:digest,changes:[]},sources:{}}));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 return createControlHandler({stateRoot:root,token,port:3000,compatibilityOnly:true,runner});
}
function request(handler,{beforeBody,bodyEntered}={}){
 const req={method:'POST',url:'/api/tasks/checkout-001/apply',headers:{host:'127.0.0.1:3000',authorization:'Bearer '+token,origin,'content-type':'application/json'},
  async *[Symbol.asyncIterator](){bodyEntered?.resolve();if(beforeBody)await beforeBody;yield Buffer.from(JSON.stringify({digest,confirmed:true}));}};
 let status;
 const res={setHeader(){},writeHead(code){status=code},end(){}};
 return handler.handle(req,res).then(()=>status);
}
test('Legacy compatibility close waits for an already dispatched supervised CLI operation',async t=>{
 const entered=deferred(),release=deferred(),calls=[];
 const handler=fixture(t,async args=>{calls.push(args);entered.resolve();await release.promise;});
 const pending=request(handler);
 await entered.promise;
 let closed=false;
 const closing=handler.close();
 assert.equal(handler.close(),closing);
 const observed=closing.then(()=>{closed=true});
 try{
  assert.equal(await request(handler),503);
  assert.equal(closed,false);
  assert.deepEqual(calls,[['apply','checkout-001',digest,'--approve']]);
 }finally{release.resolve();await pending;await observed;}
 assert.equal(await pending,200);assert.equal(closed,true);
});
test('Legacy compatibility rejects a supervised action whose body finishes after shutdown begins',async t=>{
 const bodyEntered=deferred(),release=deferred();let calls=0;
 const handler=fixture(t,async()=>{calls++});
 const pending=request(handler,{beforeBody:release.promise,bodyEntered});
 await bodyEntered.promise;
 try{await handler.close();}finally{release.resolve();}
 assert.equal(await pending,503);assert.equal(calls,0);
});
test('Legacy compatibility drains a rejected CLI operation without automatically retrying it',async t=>{
 const entered=deferred(),release=deferred();let calls=0;
 const handler=fixture(t,async()=>{calls++;entered.resolve();await release.promise;throw Error('fixture CLI failure');});
 const pending=request(handler);await entered.promise;
 const closing=handler.close();
 release.resolve();
 assert.equal(await pending,409);await closing;assert.equal(calls,1);
 assert.equal(await request(handler),503);assert.equal(calls,1);
});
