import test from 'node:test';
import assert from 'node:assert/strict';
import {runReviewTeam,teamSink} from '../apps/mcp/dist/modules/claude/team.mjs';
import {claudeArguments} from '../apps/mcp/dist/modules/claude/cli.mjs';
import {validExecutionProfile,executionProfileOf,parseClaudeUsage,encodeClaudeUsage,claudeUsageFromResult} from '@agent/contracts';
test('capacity is opt-in, bounded, and survives runner recovery',()=>{
 const profile={agent:'CLAUDE',localCd:false,integrationPr:true,maxAgents:3};
 assert.equal(validExecutionProfile(profile),true);
 assert.deepEqual(executionProfileOf({claudeLocalRequired:true,integrationPrRequired:true,maxAgents:3}),profile);
 for(const n of [0,1,6,2.5,'3',null])assert.equal(validExecutionProfile({...profile,maxAgents:n}),false);
 assert.equal(validExecutionProfile({...profile,agent:'DESKTOP'}),false);
 assert.equal(validExecutionProfile({agent:'CLAUDE',localCd:false,integrationPr:false}),true);
});
test('read-only specialist cannot request editing tools or a write scope',()=>{
 const args=claudeArguments([],false,true);
 assert.equal(args[args.indexOf('--tools')+1],'Read,Glob,Grep');
 assert.ok(!args.includes('--json-schema'));
 const deny=JSON.parse(args[args.indexOf('--settings')+1]).permissions.deny;
 for(const name of ['Edit','Write','Bash','PowerShell','Agent','Task'])assert.ok(deny.includes(name));
 assert.throws(()=>claudeArguments(['src/a.ts'],false,true));
});
test('bounded parallel review waits for every reader before writer may continue',async()=>{
 let running=0,peak=0;const logs=[];
 const result=await runReviewTeam(3,async(role,emit)=>{running++;peak=Math.max(peak,running);emit('[Claude] Reviewing');await new Promise(r=>setTimeout(r,10));running--;return role+' advice'},m=>logs.push(m));
 assert.equal(peak,3);assert.equal(running,0);assert.equal(JSON.parse(result).length,3);
 assert.equal(logs.filter(m=>m.includes(' | RUNNING | ')).length,3);
 assert.equal(logs.filter(m=>m.includes(' | DONE | ')).length,3);
 assert.equal(await runReviewTeam(1,()=>{throw Error('unexpected')},()=>{}),'');
});
test('failed reader blocks writes and does not leave other readers pending',async()=>{
 let running=0;await assert.rejects(runReviewTeam(2,async role=>{running++;try{if(role==='Diseño técnico')throw Error('failure');await new Promise(r=>setTimeout(r,10));return 'ok'}finally{running--}},()=>{}),/specialist review failed/);
 assert.equal(running,0);
});
test('attributed usage does not double count project totals',()=>{
 const logs=[],sample=encodeClaudeUsage(claudeUsageFromResult({type:'result',usage:{input_tokens:3},total_cost_usd:.01},'implementation','ok'));
 teamSink(m=>logs.push(m),2)(sample);assert.equal(logs.map(parseClaudeUsage).filter(Boolean).length,1);assert.ok(logs.some(m=>m.startsWith('[ACC] Agente 02 | USAGE | ')));
});
