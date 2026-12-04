import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {correlateRun,normalizeReport,WORKFLOW} from '../src/ci-report.mjs';
const sha='a'.repeat(40), runId='12345';
const run={id:12345,event:'workflow_dispatch',head_branch:'main',path:WORKFLOW,status:'completed',conclusion:'failure',run_attempt:1,head_sha:sha};
const artifact={schema:1,source:'github-actions',runId,attempt:'1',sha,expected:200,actual:500};
const log='2026-12-04T12:00:00Z LAB-V5 expected=200 actual=500';
test('correlates workflow, run, attempt, SHA, conclusion and controlled log evidence',()=>{
  const report=correlateRun(run,artifact,log,runId);
  assert.equal(report.status,'FAIL');assert.equal(report.actual,500);assert.equal(report.logVerified,true);
  assert.equal(correlateRun({...run,conclusion:'success'},{...artifact,actual:200},log.replace('500','200'),runId).status,'PASS');
  for(const bad of [{path:'other.yml'},{status:'in_progress'},{head_branch:'feature'},{run_attempt:2},{head_sha:'b'.repeat(40)},{conclusion:'success'}]){
    assert.throws(()=>correlateRun({...run,...bad},artifact,log,runId));
  }
  assert.throws(()=>correlateRun(run,artifact,'unrelated logs',runId));
  assert.throws(()=>correlateRun(run,{...artifact,runId:'2'},log,runId));
  assert.throws(()=>normalizeReport({...report,logVerified:false}));
  assert.equal(normalizeReport({...report,rawLog:'private'}).rawLog,undefined);
});
function harness(){
  const html=readFileSync(new URL('../src/ci-probe.html',import.meta.url),'utf8');
  const elements={run:{value:runId},arm:{},cancel:{},status:{},report:{}};
  const posted=[], handlers={}, timers=new Map();let now=0,tid=0;
  const parent={postMessage:m=>posted.push(m)};
  const window={parent,addEventListener:(type,fn)=>{handlers[type]=fn;}};
  for(const name of ['arm','cancel'])elements[name].addEventListener=(type,fn)=>{handlers[name]=fn;};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{
    window,document:{getElementById:id=>elements[id]},Date:{now:()=>now},
    setTimeout(fn,ms){timers.set(++tid,{fn,at:now+ms});return tid;},clearTimeout(id){timers.delete(id);}
  });
  const receive=m=>handlers.message({source:parent,data:{jsonrpc:'2.0',...m}});
  const advance=ms=>{const end=now+ms;for(;;){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();}now=end;};
  const calls=()=>posted.filter(m=>m.method==='tools/call'), messages=()=>posted.filter(m=>m.method==='ui/message');
  const report=r=>receive({id:calls().at(-1).id,result:{structuredContent:{report:r}}});
  receive({id:1,result:{}});
  return {elements,handlers,receive,advance,calls,messages,report,arm:()=>handlers.arm({isTrusted:true})};
}
const failed=correlateRun(run,artifact,log,runId);
test('v5 requests one analysis only for an explicitly authorized, matched FAIL',()=>{
  const h=harness();h.advance(10000);h.handlers.arm({isTrusted:false});assert.equal(h.calls().length,0);
  h.arm();h.report(null);h.advance(5000);h.report(failed);
  assert.equal(h.messages().length,1);assert.match(h.messages()[0].params.content[0].text,/ACK-CI-V5 12345/);
  h.receive({id:h.messages()[0].id,error:{code:-1,message:'denied'}});assert.match(h.elements.status.textContent,/rechazado/);
  h.arm();h.advance(180000);assert.equal(h.messages().length,1);
});
test('v5 PASS, wrong run, cancellation and timeout do not request inference',()=>{
  for(const mode of ['pass','wrong','cancel','timeout','denial']){
    const h=harness();h.arm();
    if(mode==='pass')h.report({...failed,status:'PASS',actual:200,conclusion:'success'});
    if(mode==='wrong')h.report({...failed,runId:'999'});
    if(mode==='cancel'){h.handlers.cancel();h.report(failed);}
    if(mode==='timeout'){h.advance(180000);h.report(failed);}
    if(mode==='denial')h.receive({id:h.calls()[0].id,error:{code:-1,message:'denied'}});
    h.advance(180000);assert.equal(h.messages().length,0);
  }
});
