import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAccountUsage,createAccountUsageReader,usageArgs,verifiedUsageVersion} from '../apps/mcp/dist/modules/claude/account-usage.mjs';
import {validClaudeAccountUsage} from '@agent/contracts';
const result="You are currently using your subscription to power your Claude Code usage\n\nCurrent session: 47% used · 1h 28m of 5h · resets Dec 17, 11:50am (America/Santiago)\nCurrent week (all models): 19% used · day 4 of 7 · resets Dec 20, 4pm (America/Santiago)\n\nWhat's contributing to your usage?\nApproximate · sessions on this machine only · shares overlap\n\nLast 24h · 197 requests · 41 sessions\n  36%  Turn off acc_pstack when you don't need it";
const fixture={type:'result',subtype:'success',is_error:false,local_command:'usage',num_turns:0,duration_api_ms:0,total_cost_usd:0,usage:{input_tokens:0,output_tokens:0,cache_creation_input_tokens:0,cache_read_input_tokens:0},result,session_id:'private-id',credential_expires_at:'private-expiration'};
test('parse actual observed CLI format, strip everything except observed account quotas and reset dates',()=>{
 const now=Date.now(),snapshot=parseAccountUsage(JSON.stringify(fixture),now);
 assert.deepEqual(snapshot,{observedAt:now,session:{usedPercent:47,resetText:'Dec 17, 11:50am (America/Santiago)'},week:{usedPercent:19,resetText:'Dec 20, 4pm (America/Santiago)'}});
 assert.equal(validClaudeAccountUsage({status:'fresh',snapshot},now),true);
 assert.doesNotMatch(JSON.stringify(snapshot),/private|acc_pstack|credential/);
 for(const patch of [{local_command:undefined},{num_turns:1},{duration_api_ms:1},{total_cost_usd:1},{usage:{...fixture.usage,input_tokens:1}},{result:result.replace('47%','101%')},{result:result.replace('America/Santiago','invalid/zone')},{result:result.replace('Current week (all models):','Other:')},{result:'not a subscription'}])assert.throws(()=>parseAccountUsage(JSON.stringify({...fixture,...patch}),now));
 assert.equal(validClaudeAccountUsage({status:'fresh',snapshot:{...snapshot,session_id:'private'}},now),false);
});
test('one shared native query per minute, single flight, retains stale observation and fails closed on unknown CLI version',async()=>{
 let now=Date.now(),version=verifiedUsageVersion,fail=false;const calls=[];
 const command=async(file,args,o)=>{calls.push({args,cwd:o.cwd});return {code:fail?1:0,stdout:args[0]==='--version'?version:JSON.stringify(fixture),stderr:'private'}};
 const reader=createAccountUsageReader(command,async()=>'/fake/claude',()=>now);
 const results=await Promise.all([reader.read(),reader.read(),reader.read()]);
 assert.equal(calls.length,2);assert.deepEqual(calls[1].args,[...usageArgs]);assert.equal(results[0].status,'fresh');assert.deepEqual(results[0],results[2]);
 await reader.read();assert.equal(calls.length,2);
 now+=60001;fail=true;const stale=await reader.read();assert.equal(stale.status,'stale');assert.equal(stale.snapshot.session.usedPercent,47);
 now+=60001;fail=false;version='2.2.0 (Claude Code)';const before=calls.length;assert.equal((await reader.read()).status,'stale');assert.equal(calls.length,before+1);assert.deepEqual(calls.at(-1).args,['--version']);
});
