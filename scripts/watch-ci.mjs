import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {REPO,WORKFLOW,validRunId,correlateRun} from '../src/ci-report.mjs';
const runId=process.argv[2];
if(!validRunId(runId)){console.error('Usage: npm run ci:watch -- <run-id>');process.exit(1);}
const gh=(args,timeout=20000)=>execFileSync('gh',args,{encoding:'utf8',timeout,maxBuffer:2*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1'}});
let dir;
try{
  const deadline=Date.now()+180000;
  let run;
  while(Date.now()<deadline){
    run=JSON.parse(gh(['api','repos/'+REPO+'/actions/runs/'+runId]));
    if(String(run.id)!==runId||run.event!=='workflow_dispatch'||run.head_branch!=='main'||run.path!==WORKFLOW)throw Error('Not the dedicated v5 workflow on main');
    console.log('[CI-V5] '+runId+' '+run.status+' '+(run.conclusion??''));
    if(run.status==='completed')break;
    await delay(5000);
  }
  if(run?.status!=='completed')throw Error('Observation expired; no report published');
  if(!['success','failure'].includes(run.conclusion))throw Error('Workflow did not finish with PASS/FAIL');
  // A rerun can expose logs/artifacts from different attempts; use only attempt 1 in this PoC.
  if(run.run_attempt!==1)throw Error('Use a fresh workflow dispatch, not a rerun');
  dir=mkdtempSync(join(tmpdir(),'agent-ci-v5-'));
  gh(['run','download',runId,'--repo',REPO,'--name','lab-v5-report','--dir',dir],30000);
  const artifact=JSON.parse(readFileSync(join(dir,'probe.json'),'utf8'));
  const log=gh(['run','view',runId,'--repo',REPO,'--log'],30000);
  const report=correlateRun(run,artifact,log,runId);
  const result=await fetch('http://127.0.0.1:8788/ci-report-v5',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report),signal:AbortSignal.timeout(5000)});
  if(!result.ok)throw Error('Local server rejected CI report: '+result.status);
  console.log('[CI-V5] PUBLISHED '+JSON.stringify(report));
}catch(e){console.error('[CI-V5] STOP: '+(e.message||e));process.exitCode=1;}
finally{if(dir)rmSync(dir,{recursive:true,force:true});}
