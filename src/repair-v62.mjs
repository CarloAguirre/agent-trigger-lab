import {createHash} from 'node:crypto';
export const REPO='CarloAguirre/agent-trigger-lab';
export const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
export const runId=x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x);
export const taskId=x=>typeof x==='string'&&/^[a-z0-9-]{1,40}$/.test(x);
const fail=m=>{throw Error(m)};
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,allowed)=>object(x)&&Object.keys(x).length===allowed.length&&allowed.every(k=>Object.hasOwn(x,k));
const integer=Number.isSafeInteger;
const pathOk=x=>typeof x==='string'&&/^lab\/v62\/src\/[a-z][a-z0-9-]{0,39}\.mjs$/.test(x);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function gitBlob(content){return createHash('sha1').update('blob '+Buffer.byteLength(content)+'\0').update(content).digest('hex')}
export function task(raw){
 if(!keys(raw,['id','repository','branch','base','objective','paths','cases','totalTests'])||!taskId(raw.id)||raw.repository!==REPO||typeof raw.branch!=='string'||!/^experiment\/v62-[a-z0-9-]{1,40}$/.test(raw.branch)||raw.branch==='experiment/v62-orchestrator'||!sha(raw.base)||typeof raw.objective!=='string'||!raw.objective.trim()||raw.objective.length>1000)fail('Invalid task identity');
 if(!Array.isArray(raw.paths)||raw.paths.length<1||raw.paths.length>5||!raw.paths.every(pathOk)||new Set(raw.paths).size!==raw.paths.length)fail('Invalid or duplicate allowed paths');
 if(!Array.isArray(raw.cases)||raw.cases.length<1||raw.cases.length>30||!integer(raw.totalTests)||raw.totalTests<raw.cases.length||raw.totalTests>10000)fail('Invalid acceptance criteria');
 const cases=raw.cases.map(c=>{if(!keys(c,['name','input','expected'])||!taskId(c.name)||!integer(c.input)||!integer(c.expected))fail('Invalid case');return {name:c.name,input:c.input,expected:c.expected}});
 if(new Set(cases.map(c=>c.name)).size!==cases.length)fail('Duplicate case');
 return {id:raw.id,repository:REPO,branch:raw.branch,base:raw.base,objective:raw.objective,paths:[...raw.paths].sort(),cases:cases.sort((a,b)=>a.name.localeCompare(b.name)),totalTests:raw.totalTests};
}
export function correlate(t,run,artifact,log,id,commit,passing){
 t=task(t);
 if(!runId(id)||!sha(commit)||String(run.id)!==id||run.head_sha!==commit||run.head_branch!==t.branch||run.repository?.full_name!==REPO||run.path!=='.github/workflows/ci.yml'||!['push','workflow_dispatch'].includes(run.event)||run.run_attempt!==1||run.status!=='completed'||run.conclusion!==(passing?'success':'failure')||artifact?.source!=='github-actions'||artifact.runId!==id||artifact.sha!==commit||artifact.outcome!==run.conclusion)fail('CI identity/outcome mismatch');
 const lines=log.split(/\r?\n/);
 const rows=lines.filter(l=>l.includes('LAB-V62 {')).map(l=>JSON.parse(l.slice(l.indexOf('LAB-V62 {')+8).trim()));
 if(rows.length!==t.cases.length)fail('Marker count mismatch');
 const normalized=t.cases.map(c=>{const matches=rows.filter(r=>r.name===c.name);if(matches.length!==1||matches[0].input!==c.input||matches[0].expected!==c.expected||!integer(matches[0].actual))fail('Acceptance case mismatch');return {...c,actual:matches[0].actual}});
 const failures=normalized.filter(c=>c.actual!==c.expected).length;
 const count=k=>{const matches=lines.map(l=>l.match(new RegExp('# '+k+' (\\d+)$'))).filter(Boolean);if(matches.length!==1)fail('Missing or duplicate test count');return Number(matches[0][1])};
 if(count('tests')!==t.totalTests||count('fail')!==failures||count('pass')!==t.totalTests-failures||(passing?failures!==0:failures===0))fail('QA totals inconsistent');
 return {runId:id,sha:commit,conclusion:run.conclusion,tests:t.totalTests,pass:t.totalTests-failures,fail:failures,rows:normalized};
}
export function validateProposal(t,sources,raw){
 t=task(t);
 if(!keys(raw,['taskId','base','changes'])||raw.taskId!==t.id||raw.base!==t.base||!Array.isArray(raw.changes)||!raw.changes.length||raw.changes.length>t.paths.length)fail('Invalid proposal envelope');
 const changes=raw.changes.map(c=>{
 if(!keys(c,['path','beforeSha','content'])||!t.paths.includes(c.path)||!sha(c.beforeSha)||typeof c.content!=='string'||!c.content.trim()||Buffer.byteLength(c.content)>16384||c.content.includes('\0'))fail('Invalid proposal change');
 const source=sources[c.path];
 if(!source||source.sha!==c.beforeSha||gitBlob(source.content)!==c.beforeSha||source.content===c.content)fail('Stale or unchanged source');
 return {path:c.path,beforeSha:c.beforeSha,afterSha:gitBlob(c.content),content:c.content};
 }).sort((a,b)=>a.path.localeCompare(b.path));
 if(new Set(changes.map(c=>c.path)).size!==changes.length)fail('Duplicate proposal path');
 const hash=digest({task:t,changes});
 return {hash,changes};
}
const edges={WAITING_CI:['FAILURE_DETECTED'],FAILURE_DETECTED:['ANALYSIS_REQUESTED'],ANALYSIS_REQUESTED:['AWAITING_APPROVAL'],AWAITING_APPROVAL:['APPLYING'],APPLYING:['PATCH_APPLIED','STOPPED'],PATCH_APPLIED:['VERIFYING'],VERIFYING:['COMPLETED','STOPPED']};
export function move(s,to,fields={}){
 if(!edges[s.phase]?.includes(to))fail('Invalid state transition');
 return {...s,...fields,phase:to,audit:[...s.audit,{from:s.phase,to,at:new Date().toISOString()}]};
}
export function publicState(s){
 if(!s)return null;
 const t=task(s.task);
 return {task:{id:t.id,repository:t.repository,branch:t.branch,base:t.base,paths:t.paths,totalTests:t.totalTests},phase:s.phase,failure:s.failure??null,verification:s.verification??null,patchSha:s.patchSha??null,proposalHash:s.proposal?.hash??null,audit:s.audit};
}
