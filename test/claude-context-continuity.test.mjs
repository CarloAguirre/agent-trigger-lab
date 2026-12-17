import test from 'node:test';
import assert from 'node:assert/strict';
import {createClaudeCli} from '../apps/mcp/dist/modules/claude/cli.mjs';
import {createWriterSession} from '../apps/mcp/dist/modules/claude/session.mjs';
import {createClaudeStream} from '../apps/mcp/dist/modules/claude/progress.mjs';
import {parseClaudeUsage,summarizeClaudeUsage,observeKnowledge} from '@agent/contracts';
const activityPaths=['src/a.ts','test/a.test.ts'],tests=['test/a.test.ts'],cwd=process.cwd();
const binding={cwd,paths:tests,activityPaths,phase:'tdd',efficiency:'BALANCED'};
test('TDD continuation requires confirmed native identity and exactly the previously approved full activity scope',()=>{
 const s=createWriterSession(),t=s.begin(binding);
 assert.equal(t.resume,false);assert.equal(s.finish(t,t.id,true),true);
 const w=s.begin({...binding,phase:'implementation',paths:activityPaths});
 assert.equal(w.id,t.id);assert.equal(w.resume,true);assert.equal(w.previousPhase,'tdd');
 s.finish(w,w.id,true);assert.equal(s.begin({...binding,phase:'repair',paths:activityPaths}).id,t.id);
 const rejected=createWriterSession();const first=rejected.begin(binding);rejected.finish(first,'foreign',true);
 assert.equal(rejected.begin({...binding,phase:'implementation',paths:activityPaths}).resume,false);
 assert.throws(()=>s.begin({...binding,paths:activityPaths}),/approved activity scope/);
 assert.throws(()=>s.begin({...binding,phase:'implementation',paths:['src/other.ts']}),/approved activity scope/);
 const foreign=createWriterSession();const x=foreign.begin(binding);foreign.finish(x,x.id,true);
 const other=['src/b.ts','test/a.test.ts'];assert.equal(foreign.begin({...binding,phase:'implementation',paths:other,activityPaths:other}).resume,false);
});
test('CLI passes test-only tools then full approved tools, only new Pstack documents and real handoff',async()=>{
 const calls=[],logs=[];
 const run=createClaudeCli('/fake/claude',async(_file,args,o)=>{
  calls.push({args,input:o.input});const flag=args.includes('--resume')?'--resume':'--session-id';
  return {code:0,stdout:JSON.stringify({type:'result',subtype:'success',is_error:false,session_id:args[args.indexOf(flag)+1],result:'done'}),stderr:''};
 });
 const invoke=(phase,paths,extra={})=>run({cwd,paths,activityPaths,phase,efficiency:'BALANCED',prompt:'FULL_REFERENCE_AND_ACCEPTANCE_FIXTURE',signal:new AbortController().signal,deadline:Date.now()+30000,emit:m=>logs.push(m),...extra});
 await invoke('tdd',tests);
 await invoke('implementation',activityPaths,{continuationPrompt:'REAL_TDD_RESULT_AND_ACCEPTANCE'});
 const [t,w]=calls;
 assert.equal(w.args[w.args.indexOf('--resume')+1],t.args[t.args.indexOf('--session-id')+1]);
 assert.doesNotMatch(t.args[t.args.indexOf('--allowedTools')+1],/Edit\(\.\/src\/a\.ts\)/);
 assert.match(w.args[w.args.indexOf('--allowedTools')+1],/Edit\(\.\/src\/a\.ts\)/);
 assert.match(t.input,/FULL_REFERENCE_AND_ACCEPTANCE_FIXTURE/);
 assert.match(w.input,/REAL_TDD_RESULT_AND_ACCEPTANCE/);
 assert.doesNotMatch(w.input,/FULL_REFERENCE_AND_ACCEPTANCE_FIXTURE/);
 assert.doesNotMatch(w.input,/--- Pstack: skills\/tdd\/SKILL.md ---/);
 assert.match(w.input,/--- Pstack: skills\/poteto-mode\/playbooks\/feature.md ---/);
 assert.ok(w.input.length<t.input.length);
 const event='[ACC] ACC-EFF-001 · Sesión TDD a implementación reutilizada y confirmada';
 assert.ok(logs.includes(event));assert.equal(observeKnowledge(event).ruleId,'ACC-EFF-004');
 const report=summarizeClaudeUsage(logs.map(message=>({activityId:'a',message})));assert.equal(report.efficiency.resumed,1);assert.equal(report.efficiency.resumeRequests,1);
});
test('interrupted native stream accounts observed message usage once and labels lower-bound totals partial',async()=>{
 const logs=[];
 const event=(id,output)=>JSON.stringify({type:'assistant',message:{id,usage:{input_tokens:2,output_tokens:output,cache_read_input_tokens:7,cache_creation_input_tokens:3},content:[]}})+'\n';
 const run=createClaudeCli('/fake/claude',async(_file,_args,o)=>{
  for(const line of [event('msg_a',1),event('msg_a',4),event('msg_b',2)])o.onStdout(Buffer.from(line));
  throw Error('Command timed out');
 });
 await assert.rejects(run({cwd,paths:activityPaths,phase:'implementation',prompt:'fixture',signal:new AbortController().signal,deadline:Date.now()+30000,emit:m=>logs.push(m)}),/timed out/);
 const sample=logs.map(parseClaudeUsage).filter(Boolean);assert.deepEqual(sample,[{phase:'implementation',outcome:'failed',input:4,output:6,cacheRead:14,cacheWrite:6,costUsd:null,partial:true}]);
 const report=summarizeClaudeUsage(logs.map(message=>({activityId:'a',message})));assert.equal(report.total.calls,1);assert.equal(report.total.output.total,6);assert.equal(report.total.output.partial,true);
 const stream=createClaudeStream(()=>{});stream.write(Buffer.from(event('msg_a',5)));assert.equal(stream.observedUsage('repair','failed').output,5);
});
