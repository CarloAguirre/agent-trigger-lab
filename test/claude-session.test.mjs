import test from 'node:test';
import assert from 'node:assert/strict';
import {createClaudeCli,claudeArguments} from '../apps/mcp/dist/modules/claude/cli.mjs';
import {createWriterSession} from '../apps/mcp/dist/modules/claude/session.mjs';
import {createActivityEfficiency,selectReviewModel} from '../apps/mcp/dist/modules/claude/efficiency.mjs';
import {technicalSnapshot} from '../apps/mcp/dist/modules/claude/technical-context.mjs';
import {encodeClaudeUsage,summarizeClaudeUsage,parseClaudeUsage,observeKnowledge} from '@agent/contracts';
const b={cwd:process.cwd(),paths:['src/a.ts'],efficiency:'BALANCED',phase:'implementation'};
test('writer sessions bind exact scope and never resume across TDD, failure or a changed directory',()=>{
 const s=createWriterSession(),first=s.begin(b);
 assert.equal(first.resume,false);assert.equal(s.finish(first,first.id,true),true);
 const repair=s.begin({...b,phase:'repair'});assert.equal(repair.id,first.id);assert.equal(repair.resume,true);
 s.finish(repair,repair.id,false);assert.equal(s.begin({...b,phase:'repair'}).resume,false);
 const second=s.begin(b);s.finish(second,second.id,true);
 assert.equal(s.begin({...b,phase:'tdd'}),undefined);
 assert.equal(s.begin({...b,phase:'repair'}).resume,false);
 const third=s.begin(b);s.finish(third,third.id,true);
 const changed=s.begin({...b,phase:'repair',paths:['src/b.ts']});assert.notEqual(changed.id,third.id);
 const foreign=createWriterSession().begin({...b,phase:'repair'});assert.notEqual(foreign.id,first.id);
 assert.throws(()=>claudeArguments([],false,true,{session:first}));assert.throws(()=>claudeArguments(b.paths,false,false,{model:'haiku'}));
});
test('CLI sends fresh session UUID and resumes only confirmed writer with same flags; no replay after failure',async()=>{
 const calls=[],logs=[];let mismatch=false;
 const run=createClaudeCli('/fake/claude',async(_file,args,o)=>{
  calls.push({args,input:o.input});
  const key=args.includes('--resume')?'--resume':'--session-id',id=args[args.indexOf(key)+1];
  return {code:0,stdout:JSON.stringify({type:'result',subtype:'success',is_error:false,session_id:mismatch?'foreign':id,result:'done'}),stderr:''};
 });
 const invoke=(phase,extra={})=>run({...b,phase,prompt:'FULL_CONTEXT_FIXTURE',signal:new AbortController().signal,deadline:Date.now()+30000,emit:m=>logs.push(m),...extra});
 await invoke('implementation');await invoke('repair',{repairPrompt:'REPAIR_FIXTURE'});
 const a=calls[0],r=calls[1],id=a.args[a.args.indexOf('--session-id')+1];
 assert.equal(r.args[r.args.indexOf('--resume')+1],id);
 assert.equal(a.args[a.args.indexOf('--allowedTools')+1],r.args[r.args.indexOf('--allowedTools')+1]);
 assert.match(r.input,/REPAIR_FIXTURE/);assert.match(r.input,/Pstack Full/);assert.doesNotMatch(r.input,/FULL_CONTEXT_FIXTURE/);
 assert.ok(logs.includes('[ACC] ACC-EFF-001 · Sesión de reparación reutilizada y confirmada'));
 mismatch=true;await assert.rejects(invoke('repair',{repairPrompt:'retry'}),/session could not be verified/);
 assert.equal(calls.length,3);assert.equal(logs.map(parseClaudeUsage).filter(Boolean).length,3);
 mismatch=false;await invoke('repair');assert.ok(calls[3].args.includes('--session-id'));
});
test('model routing keeps critical reviews and deep mode on configured model',()=>{
 assert.equal(selectReviewModel('QA y pruebas',{objective:'Revisión'},['src/a.ts'],'BALANCED'),'haiku');
 assert.equal(selectReviewModel('Integración',{objective:'Integración'},['apps/api/src/a.ts','apps/web/src/App.tsx'],'BALANCED'),'sonnet');
 assert.equal(selectReviewModel('QA y pruebas',{objective:'Autenticación'},['apps/api/src/auth.ts'],'ECONOMY'),undefined);
 assert.equal(selectReviewModel('Seguridad y límites',{},['src/a.ts'],'BALANCED'),undefined);
 assert.equal(selectReviewModel('Diseño técnico',{},['src/a.ts'],'ECONOMY'),undefined);
 assert.equal(selectReviewModel('QA y pruebas',{},['src/a.ts'],'DEEP'),undefined);
 const args=claudeArguments([],false,true,{model:'haiku'});assert.equal(args[args.indexOf('--model')+1],'haiku');assert.equal(args[args.indexOf('--tools')+1],'Read,Glob,Grep');
});
test('repair guard warns on observed budget and stops repeated candidates, never a new candidate merely for spending',()=>{
 const e=createActivityEfficiency('ECONOMY'),sample=encodeClaudeUsage({phase:'implementation',outcome:'ok',input:1,output:120000,cacheWrite:0,cacheRead:999999,costUsd:100});
 e.observe(sample);e.observe('[ACC] Agente 01 | USAGE | '+sample);
 const first=e.failure('a','Test','error A');assert.equal(first.warn,true);assert.equal(first.stop,false);assert.equal(first.calls,1);
 const progress=e.failure('b','Test','error B');assert.equal(progress.stop,false);
 const repeat=e.failure('c','Test','error B');assert.equal(repeat.stop,false);assert.equal(e.failure('b','Test','error B').reason,'cycle');
 const low=createActivityEfficiency('BALANCED');assert.equal(low.failure('x','Build','error').stop,false);assert.equal(low.failure('x','Build','new message').reason,'unchanged');
 const partial=createActivityEfficiency('BALANCED');partial.observe(encodeClaudeUsage({phase:'review',outcome:'failed',input:null,output:null,cacheWrite:null,cacheRead:null,costUsd:null}));assert.equal(partial.failure('x','Test','error').partial,true);
});
test('shared technical index is deterministic and bounded by verified paths, excludes secrets/prototype',()=>{
 const tree=['src/a.ts','src/b.ts','src/.env','prototipo/design/maqueta.html','package.json','package-lock.json','other/unrelated.ts'].map(p=>'100644 blob '+'a'.repeat(40)+'\t'+p).join('\0')+'\0';
 const snap=technicalSnapshot('Example/sandbox','b'.repeat(40),tree,['src/a.ts']);
 assert.deepEqual(JSON.parse(snap.content).files.map(x=>x.path),['src/a.ts','package.json','src/b.ts']);
 assert.equal(snap.hash,technicalSnapshot('Example/sandbox','b'.repeat(40),tree,['src/a.ts']).hash);
 assert.notEqual(snap.hash,technicalSnapshot('Example/sandbox','c'.repeat(40),tree,['src/a.ts']).hash);
 assert.doesNotMatch(snap.content,/\.env|maqueta|package-lock/);
});
test('phase and slot accounting do not double count and model routing/resume are observed',()=>{
 const usage=encodeClaudeUsage({phase:'repair',outcome:'ok',input:1,output:2,cacheWrite:3,cacheRead:4,costUsd:.01});
 const resumed='[ACC] ACC-EFF-001 · Sesión de reparación reutilizada y confirmada';
 const messages=[usage,'[ACC] Agente 01 | USAGE | '+usage,'[ACC] Eficiencia Claude v1 | repair | default | resume',resumed,'[ACC] ACC-EFF-003 · Reparación detenida sin progreso · unchanged'];
 const r=summarizeClaudeUsage(messages.map(message=>({activityId:'a',message})));
 assert.equal(r.total.calls,1);assert.equal(r.efficiency.phases[0].totals.calls,1);assert.equal(r.efficiency.agents[0].totals.calls,1);
 assert.equal(r.efficiency.resumed,1);assert.equal(r.efficiency.resumeRequests,1);assert.equal(r.efficiency.stoppedRepairs,1);
 assert.equal(observeKnowledge(resumed).ruleId,'ACC-EFF-001');assert.equal(observeKnowledge('[Claude] '+resumed),null);
});
