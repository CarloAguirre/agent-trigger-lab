import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {DataSource} from 'typeorm';
import {NestFactory} from '@nestjs/core';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseModule} from '../apps/api/dist/database/database.module.js';
import {ProjectSnapshotRepository} from '../apps/api/dist/modules/projects/repositories/project-snapshot.repository.js';
import {PlanSnapshotRepository} from '../apps/api/dist/modules/planning/repositories/plan-snapshot.repository.js';
import {CurrentProjectStateRepository} from '../apps/api/dist/modules/projects/repositories/current-project-state.repository.js';
import {PostgresMultiExecutionStore} from '../apps/api/dist/modules/multi-agent/repositories/postgres-multi-execution.store.js';
import {createMultiRuntime} from '../apps/api/dist/modules/multi-agent/services/multi-runtime.js';
import {createMultiMcpClient} from '../apps/api/dist/modules/multi-agent/infrastructure/multi-mcp-client.js';
import {createMultiClaimHandler} from '../apps/api/dist/modules/multi-agent/infrastructure/multi-claim-http.js';
import {createMultiClaimClient} from '../apps/mcp/dist/modules/workspace/multi-claim-client.mjs';
import {createLab} from '../apps/mcp/dist/main.mjs';
import {createLocalCd} from '../apps/api/dist/modules/local-cd/local-cd.service.js';
import {createGithubActivityAdapter} from '../apps/api/dist/modules/multi-agent/infrastructure/github-activity.js';
import {createGithubNativeMergeAdapter} from '../apps/api/dist/modules/multi-agent/infrastructure/github-native-merge.js';
import {createGithubPrPolicyReader} from '../apps/api/dist/modules/multi-agent/infrastructure/github-pr-policy.js';
import {integrationBranch} from '../apps/api/dist/modules/multi-agent/domain/execution-state.js';
import {createProjects,parseEDT} from '../apps/api/src/project-workspace.mjs';
import {hash,methodology} from '@agent/contracts/planning';
import {localCdSteps} from '@agent/contracts';
const url=process.env.ACC_TEST_DATABASE_URL,repository='Example/sandbox',base='b'.repeat(40),workflow={id:5,name:'CI',path:'.github/workflows/ci.yml'};
const sha=v=>createHash('sha1').update(v).digest('hex');
const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',r));
const close=s=>new Promise(r=>s.close(r));
// Fake remote transport only. Real adapters must validate these observations.
function remote(id){
 const refs=new Map([['main',base]]),commits=new Map(),prs=new Map(),runs=new Map(),writes=[];
 let sequence=0;
 const integration=integrationBranch(id);
 function add(kind,parents,files,tree){
  const s=sha(kind+':'+(++sequence));
  commits.set(s,{sha:s,parents:parents.map(sha=>({sha})),files,commit:{tree:{sha:tree??sha('tree:'+s)}}});return s;
 }
 function combinedTree(b,h){return commits.get(h).parents[0].sha===b?commits.get(h).commit.tree.sha:sha('combined:'+b+':'+h)}
 function commitAgent(c){
  const l=c.lease;assert.equal(refs.get(l.branch),l.baseSha);
  const s=add('agent',[l.baseSha],c.activity.paths.map(filename=>({filename,status:'modified'})));
  refs.set(l.branch,s);return s;
 }
 function pr(n){
  const p=prs.get(n);assert.ok(p);
  return {number:n,state:p.merged?'closed':'open',merged:!!p.merged,draft:false,merge_commit_sha:p.merged||null,head:{ref:p.head,sha:refs.get(p.head),repo:{full_name:repository}},base:{ref:p.base,sha:refs.get(p.base),repo:{full_name:repository}}};
 }
 const gh=async args=>{
  assert.equal(args[0],'api');
  const field=k=>args.find(a=>a.startsWith(k+'='))?.slice(k.length+1);
  if(args[1]==='graphql'){
   const p=pr(Number(field('number')));
   return {data:{repository:{nameWithOwner:repository,pullRequest:{number:p.number,state:'OPEN',isDraft:false,headRefName:p.head.ref,headRefOid:p.head.sha,baseRefName:p.base.ref,baseRefOid:p.base.sha,headRepository:{nameWithOwner:repository},baseRepository:{nameWithOwner:repository},mergeable:'MERGEABLE',mergeStateStatus:'CLEAN',reviewDecision:null}}}};
  }
  assert.ok(args[1].startsWith('repos/'+repository+'/'));
  const path=args[1].slice(('repos/'+repository+'/').length);
  if(path.startsWith('git/ref/heads/')){
   const branch=decodeURIComponent(path.slice(14));assert.ok(refs.has(branch));return {ref:'refs/heads/'+branch,object:{type:'commit',sha:refs.get(branch)}};
  }
  if(path==='actions/workflows/5')return {...workflow,state:'active'};
  if(path==='git/refs'){
   assert.ok(args.includes('POST'));const branch=field('ref').slice(11),s=field('sha');
   assert.ok(branch.startsWith('experiment/'));assert.ok(!refs.has(branch));refs.set(branch,s);writes.push({kind:'ref',branch});
   return {ref:'refs/heads/'+branch,object:{type:'commit',sha:s}};
  }
  if(path==='pulls'){
   const head=field('head'),b=field('base'),n=prs.size+1;
   assert.equal(b,integration);assert.ok(head.startsWith('experiment/activity-'));prs.set(n,{head,base:b,merged:false});writes.push({kind:'pr',n});return pr(n);
  }
  if(/^pulls\/\d+$/.test(path))return pr(Number(path.split('/')[1]));
  if(/^pulls\/\d+\/merge$/.test(path)){
   const n=Number(path.split('/')[1]),p=prs.get(n),b=refs.get(p.base),h=refs.get(p.head);
   assert.ok(args.includes('PUT'));assert.equal(field('sha'),h);assert.equal(field('merge_method'),'merge');assert.equal(p.base,integration);assert.equal(p.merged,false);
   const s=add('native',[b,h],commits.get(h).files,combinedTree(b,h));p.merged=s;refs.set(p.base,s);writes.push({kind:'native',n,sha:s});return {merged:true,sha:s};
  }
  if(path==='git/commits'){
   const parents=args.filter(a=>a.startsWith('parents[]=')).map(a=>a.slice(10));
   assert.equal(parents.length,2);assert.equal(field('tree'),combinedTree(...parents));
   return {sha:add('candidate',parents,commits.get(parents[1]).files,field('tree'))};
  }
  if(path==='merges'){
   const branch=field('base'),b=refs.get(branch),h=field('head');assert.ok(branch.startsWith('experiment/candidate-'));
   const s=add('candidate',[b,h],commits.get(h).files,combinedTree(b,h));refs.set(branch,s);return {sha:s};
  }
  if(path.startsWith('commits/')){const s=path.slice(8,48);assert.ok(commits.has(s));return structuredClone(commits.get(s))}
  if(path.startsWith('compare/')){
   const [b,s]=path.slice(8).split('?')[0].split('...'),c=commits.get(s);assert.equal(c.parents[0].sha,b);
   return {base_commit:{sha:b},merge_base_commit:{sha:b},status:'ahead',files:c.files};
  }
  if(path.startsWith('actions/workflows/5/runs?')){
   const p=new URLSearchParams(path.split('?')[1]),s=p.get('head_sha'),branch=p.get('branch');
   assert.equal(refs.get(branch),s);const key=branch+':'+s;
   if(!runs.has(key))runs.set(key,{id:runs.size+100,head_sha:s,head_branch:branch,workflow_id:5,event:'push',run_attempt:1,status:'completed',conclusion:'success'});
   return {workflow_runs:[runs.get(key)]};
  }
  if(/^actions\/runs\/\d+\/jobs\?/.test(path)){
   const n=Number(path.split('/')[2]),r=[...runs.values()].find(r=>r.id===n);assert.ok(r);return {total_count:1,jobs:[{head_sha:r.head_sha,conclusion:'success'}]};
  }
  assert.fail('Unexpected GitHub request '+path);
 };
 return {gh,commitAgent,refs,writes,runs};
}
test('Full v9 runtime: PostgreSQL CAS, two MCP sessions, native PR gates, dependency and human acceptance',{skip:!url&&!process.env.ACC_REQUIRE_DB_TESTS},async t=>{
 assert.ok(url,'ACC_TEST_DATABASE_URL is required');
 const schema='acc_test_'+randomUUID().replaceAll('-',''),admin=new DataSource({type:'postgres',url,synchronize:false});
 await admin.initialize();let app,runtime;
 const root=mkdtempSync(join(tmpdir(),'acc-multi-e2e-')),servers=[];
 t.after(async()=>{try{await runtime?.close();await Promise.all(servers.map(close));if(app)await app.close()}finally{try{await admin.query('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE')}finally{await admin.destroy();rmSync(root,{recursive:true,force:true})}}});
 await admin.query('CREATE SCHEMA "'+schema+'"');
 app=await NestFactory.createApplicationContext(DatabaseModule.register(url,schema),{logger:false,abortOnError:false});
 const db=app.get(DataSource),store=app.get(PostgresMultiExecutionStore),projects=app.get(ProjectSnapshotRepository),plans=app.get(PlanSnapshotRepository),current=app.get(CurrentProjectStateRepository);
 await db.runMigrations();
 const digest='a'.repeat(64),parsed=parseEDT({EDT_Detalle:[
 ['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Dev','QA','HH base','Descripción específica'],
 ['T01','A','Dev','M','S','API','EDT','Dev','Desarrollo',5,0,5,'Synthetic'],
 ['T02','A','Dev','M','S','Web','EDT','Dev','Desarrollo',5,0,5,'Synthetic'],
 ['T03','A','Dev','M','S','Tests','EDT','Dev','Desarrollo',5,0,5,'Synthetic'],
 ['T04','A','QA','M','S','QA acceptance','EDT','QA','QA',0,5,5,'Synthetic']
 ]},digest);
 const project=createProjects(root).save({name:'Multi e2e fixture',filename:'fixture.xlsx',digest,parsed}),id=project.id;
 await projects.saveSnapshot(project);
 const activities=project.activities.map(a=>({id:a.id,wbs:a.wbs,row:a.row,title:a.title,role:a.role,scope:a.scope,stage:a.stage,description:a.description}));
 const paths=['src/api.ts','src/web.ts','src/tests.ts'];
 const raw={schema:2,projectId:id,projectName:project.name,edtSha:digest,repository:{name:repository,branch:'main',sha:base,workflow,paths},methodology,activities,assumptions:project.assumptions,stages:project.stages};
 const context={...raw,contextHash:hash(raw)},order=activities.map(a=>a.id);
 const tasks=activities.map((a,i)=>({id:a.id,mode:i===3?'EXTERNAL':'AGENT',objective:'Implement '+a.title,dependencies:i===2?order.slice(0,2):i===3?[order[2]]:[],acceptance:['Observed behavior'],validation:i===3?'Manual':'CI',blockers:[],principles:['prove-it-works'],paths:i===3?[]:[paths[i]]}));
 const proposalHash=hash({contextHash:context.contextHash,activities:tasks});
 const approved={phase:'PLAN_REVIEWED',context,pstackRef:methodology.commit,createdAt:new Date(1000).toISOString(),reviewedAt:new Date(2000).toISOString(),plan:{activities:tasks,order,proposalHash}};
 const saved=await plans.saveSnapshot(id,approved);
 const checkedAt=new Date(1000).toISOString();
 const integrations={github:{repository,branch:'main',baseSha:base,branchProtected:false,workflow,permissions:{pull:true,push:true,admin:false},login:'fixture',checkedAt},pstack:{repository:methodology.repository,ref:methodology.commit,configuredAt:checkedAt}};
 await db.transaction(m=>current.initializeInTransaction(m,id,integrations,saved.revisionHash));
 const now=()=>3000,bridgeKey='c'.repeat(64),claimKey='d'.repeat(64),fixture=remote(id);
 let handler;const backend=createServer((req,res)=>{if(!handler?.(req,res)){res.statusCode=404;res.end()}});
 await listen(backend);servers.push(backend);
 const lab=createLab({log:()=>{},multiAgent:{bridgeKey,now,commitClaim:createMultiClaimClient(claimKey,fetch,backend.address().port)}});
 await Promise.all([listen(lab.mcp),listen(lab.admin)]);servers.push(lab.mcp,lab.admin);
 const client=createMultiMcpClient(bridgeKey,fetch,lab.admin.address().port),localCd=createLocalCd(now,{allowCombined:true}),{key}=localCd.pair(repository);
 runtime=createMultiRuntime({store,current:id=>current.get(id),client,localCd,assertOwned:()=>{},now,interval:0,github:c=>createGithubActivityAdapter(c,fixture.gh,now),native:(c,p)=>createGithubNativeMergeAdapter(c,p,fixture.gh,now),readPolicy:r=>createGithubPrPolicyReader(r,fixture.gh)});
 handler=createMultiClaimHandler(backend.address().port,claimKey,c=>runtime.claim(c),()=>{});
 const call=async(name,args)=>{
  const r=await fetch('http://127.0.0.1:'+lab.mcp.address().port+'/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});
  return (await r.json()).result;
 };
 const launched=await runtime.play(id,{proposalHash,agentCount:2,experimentalHostConfirmed:true});
 assert.equal(launched.launches.length,2);
 await runtime.step();assert.equal(fixture.writes.length,0);
 const agents=[];
 for(const l of launched.launches){
  const bootstrap=l.prompt.match(/bootstrap ([a-f0-9]{64})/)[1];
  const r=await call('bind_multi_agent_v90',{sessionId:l.sessionId,bootstrap});assert.ok(!r.isError);
  agents.push({sessionId:l.sessionId,dispatchKey:r._meta.multiAgentView.dispatchKey,viewKey:r._meta.multiAgentView.viewKey});
 }
 const heartbeat=async a=>(await call('get_multi_agent_status_v90',{sessionId:a.sessionId,viewKey:a.viewKey})).structuredContent;
 await Promise.all(agents.map(heartbeat));await runtime.step();assert.equal(fixture.writes.length,0);
 for(const a of agents){const checked=await call('dispatch_multi_agent_activity_v90',{sessionId:a.sessionId,dispatchKey:a.dispatchKey,leaseId:a.sessionId});assert.equal(checked.structuredContent.phase,'PREFLIGHT_OK')}
 await heartbeat(agents[0]);await runtime.step();assert.equal(fixture.writes.length,0);
 await heartbeat(agents[1]);await runtime.step();
 assert.equal((await store.read(id)).leases.length,2);assert.equal(fixture.writes.filter(x=>x.kind==='ref').length,3);
 const claim=async a=>{
  const s=await heartbeat(a);assert.ok(s.dispatchLeaseId);assert.equal((await heartbeat(a)).dispatchLeaseId,null);
  const r=await call('dispatch_multi_agent_activity_v90',{sessionId:a.sessionId,dispatchKey:a.dispatchKey,leaseId:s.dispatchLeaseId});assert.equal(r.structuredContent.phase,'CLAIMED');return r.structuredContent.activity;
 };
 const first=await Promise.all(agents.map(claim));
 assert.deepEqual(first.map(c=>c.activity.id),order.slice(0,2));assert.notEqual(first[0].lease.branch,first[1].lease.branch);assert.ok(first.every(c=>c.lease.baseSha===base));
 for(const c of first)fixture.commitAgent(c);
 const jobs=[];
 const report=()=>{
  const {job}=localCd.poll(key);assert.ok(job,'Expected local job');jobs.push(job);
  localCd.report(key,{jobId:job.jobId,commit:job.commit,status:'PASS',steps:localCdSteps.map(name=>({name,exitCode:0,durationMs:1}))});return job;
 };
 const integrate=async(index)=>{
  await runtime.step();assert.equal((await runtime.status(id)).waiting,'WAITING_CD');
  const pre=report(),before=(await store.read(id)).integrationSha;
  await runtime.step();assert.equal((await runtime.status(id)).waiting,'WAITING_MERGED_CI');
  const actual=fixture.refs.get(integrationBranch(id));assert.notEqual(actual,pre.commit);assert.equal((await store.read(id)).integrationSha,before);
  await runtime.step();assert.equal((await runtime.status(id)).waiting,'WAITING_MERGED_CD');assert.equal((await store.read(id)).integrations.length,index);
  const post=report();assert.equal(post.commit,actual);assert.notEqual(post.runId,pre.runId);assert.notEqual(post.jobId,pre.jobId);
  await runtime.step();const s=await store.read(id);assert.equal(s.integrationSha,actual);assert.equal(s.integrations.length,index+1);assert.equal(s.integrations[index].nativeMerge.preCandidateSha,pre.commit);
 };
 await integrate(0);
 assert.ok(!(await store.read(id)).leases.some(l=>l.activityId===order[2]));
 await integrate(1);
 const third=await claim(agents[0]);assert.equal(third.activity.id,order[2]);assert.equal(third.lease.baseSha,(await store.read(id)).integrationSha);
 fixture.commitAgent(third);await integrate(2);
 assert.equal((await runtime.status(id)).blocked.find(x=>x.activityId===order[3]).reason,'HUMAN');
 const final=await runtime.acceptHuman(id,proposalHash,order[3],'QA reviewed');
 assert.equal(final.state,'COMPLETED');assert.equal(final.sessionRevocationConfirmed,true);assert.equal(final.snapshot.leases.length,0);
 assert.equal(final.snapshot.humanEvidence[0].activityId,order[3]);assert.equal(jobs.length,6);
 assert.equal(fixture.writes.filter(w=>w.kind==='native').length,3);assert.equal(fixture.refs.get('main'),base);
 assert.deepEqual(await store.read(id),final.snapshot);assert.ok(!JSON.stringify(final).includes(agents[0].dispatchKey));
 assert.equal((await call('dispatch_multi_agent_activity_v90',{sessionId:agents[0].sessionId,dispatchKey:agents[0].dispatchKey,leaseId:first[0].lease.leaseId})).isError,true);
});
