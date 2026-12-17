import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyClaudeUsage,encodeClaudeUsage,summarizeClaudeUsage} from '@agent/contracts';
import {tokenCount,tokenMetric} from '../apps/web/src/modules/projects/domain/token-display.ts';
import {readQuotaObservation,saveQuotaObservation,validQuotaObservation,saveAccountUsage} from '../apps/web/src/modules/projects/domain/account-usage.ts';
import {readFile} from 'node:fs/promises';
test('token view sums input, output and both caches, never estimates unavailable or price',()=>{
 const s={phase:'implementation',outcome:'ok',input:10,output:5,cacheRead:30,cacheWrite:20,costUsd:123.4};
 const r=summarizeClaudeUsage([{activityId:'a',message:encodeClaudeUsage(s)},{activityId:'a',message:encodeClaudeUsage({...s,cacheWrite:null,output:null})}]);
 assert.deepEqual(tokenCount(r.total),{total:105,known:true,partial:true});
 assert.deepEqual(tokenMetric(r.total,r.total.output),{total:5,known:true,partial:true});
 assert.deepEqual(tokenCount(emptyClaudeUsage()),{total:0,known:false,partial:false});
});
test('quota-only snapshot reads historic percentages without copying subscription prices, accepts optional reset dates',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)},now=Date.now();
 saveAccountUsage(storage,{schema:1,mode:'subscription',monthlyUsd:25,sessionPercent:0,weeklyPercent:14,observedAt:now});
 assert.deepEqual(readQuotaObservation(storage),{schema:2,sessionPercent:0,weeklyPercent:14,observedAt:now,sessionResetAt:null,weeklyResetAt:null});
 const value={...readQuotaObservation(storage),sessionResetAt:now+3600000,weeklyResetAt:now+3*86400000};saveQuotaObservation(storage,value);assert.deepEqual(readQuotaObservation(storage),value);
 for(const patch of [{sessionPercent:101},{monthlyUsd:25},{sessionResetAt:now-1},{weeklyResetAt:NaN}])assert.equal(validQuotaObservation({...value,...patch}),false);
});
test('consumption view has one table and no displayed price, agent monitor displays tokens',async()=>{
 const prefix='apps/web/src/modules/projects/components/';
 const usage=await readFile(prefix+'ClaudeUsage.tsx','utf8'),quota=await readFile(prefix+'AccountUsage.tsx','utf8'),agent=await readFile(prefix+'AgentTeam.tsx','utf8');
 assert.equal((usage.match(/<table>/g)??[]).length,1);assert.doesNotMatch(usage,/<Metric|<details|US\$|Equiv\. API|Cargo efectivo/);assert.doesNotMatch(quota,/US\$|USD|monthlyUsd|facturaci/);assert.doesNotMatch(agent,/US\$|Equiv\. API/);
 assert.match(quota,/<progress/);assert.match(agent,/tokens/);
});
