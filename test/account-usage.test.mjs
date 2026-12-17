import test from 'node:test';
import assert from 'node:assert/strict';
import {readAccountUsage,saveAccountUsage,validAccountUsage} from '../apps/web/src/modules/projects/domain/account-usage.ts';
test('account observations stay explicitly manual and reject impossible values',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 assert.equal(readAccountUsage(storage),null);
 const snapshot={schema:1,mode:'subscription',monthlyUsd:25,sessionPercent:100,weeklyPercent:14,observedAt:Date.now()};
 assert.equal(validAccountUsage(snapshot),true);saveAccountUsage(storage,snapshot);assert.deepEqual(readAccountUsage(storage),snapshot);
 for(const patch of [{weeklyPercent:101},{monthlyUsd:-1},{mode:'api'},{sessionPercent:NaN},{observedAt:0},{costUsd:25}])assert.throws(()=>saveAccountUsage(storage,{...snapshot,...patch}));
 assert.equal(validAccountUsage({...snapshot,monthlyUsd:null,sessionPercent:null,weeklyPercent:null}),true);
 assert.equal(validAccountUsage({...snapshot,mode:'api',monthlyUsd:null}),true);
});
