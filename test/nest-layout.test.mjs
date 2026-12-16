import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
const api=new URL('../apps/api/',import.meta.url);
const exists=p=>existsSync(new URL(p,api));
test('Nest uses the conventional source and output roots without stale nested entrypoints',()=>{
 for(const p of ['src/main.ts','src/app.module.ts','src/modules/projects/dto/project-import.dto.ts','src/database/database.module.ts','src/common/http/project-http.ts','dist/main.js','dist/app.module.js','dist/modules/projects/dto/project-import.dto.js','dist/database/migrate.js','dist/database/import-history.js'])assert.ok(exists(p),p);
 assert.equal(exists('src/nest'),false);
 assert.equal(exists('dist/nest'),false);
 const pkg=JSON.parse(readFileSync(new URL('../../package.json',api),'utf8'));
 for(const k of ['db:migrate','db:import','db:activate'])assert.match(pkg.scripts[k],/apps\/api\/dist\/database\//);
});

test('Projects domain and import service compile from strict TypeScript; compatibility modules only re-export',async()=>{
 const domain=await import('../apps/api/dist/modules/projects/domain/project-snapshot.js');
 const compat=await import('../apps/api/src/project-workspace.mjs');
 const service=await import('../apps/api/dist/modules/projects/services/project-import.service.js');
 assert.equal(domain.parseEDT,compat.parseEDT);assert.equal(domain.buildProjectSnapshot,compat.buildProjectSnapshot);
 assert.equal(typeof service.readProjectWorkbook,'function');assert.equal(typeof service.importProjectWorkbook,'function');
 for(const p of ['src/modules/projects/domain/project-snapshot.ts','src/modules/projects/services/project-import.service.ts','src/modules/projects/repositories/file-project.store.ts'])assert.ok(exists(p),p);
});

test('XLSX import runs the compiled TypeScript worker and parser without changing compatibility identity',async()=>{
 const compiled=await import('../apps/api/dist/modules/projects/infrastructure/edt-ooxml.js');
 const legacy=await import('../apps/api/src/edt-ooxml.mjs');
 assert.equal(compiled.readEDTSheets,legacy.readEDTSheets);
 assert.ok(exists('dist/modules/projects/infrastructure/edt-worker.js'));
 const source=readFileSync(new URL('src/modules/projects/services/project-import.service.ts',api),'utf8');
 assert.match(source,/\.\.\/infrastructure\/edt-worker\.js/);
 assert.match(source,/--max-old-space-size=256/);
 await assert.rejects(()=>compiled.readEDTSheets(Buffer.from('not an xlsx')),/XLSX inválido/);
});

test('Integrations uses typed shared policy, operations and the legacy adapter re-exports',async()=>{
 const policy=await import('../apps/api/dist/modules/integrations/domain/integration-policy.js');
 const operations=await import('../apps/api/dist/modules/integrations/services/integration-operations.js');
 const adapter=await import('../apps/api/dist/modules/integrations/repositories/file-integration.store.js');
 const legacy=await import('../apps/api/src/integrations.mjs');
 assert.equal(legacy.chatUrl,policy.chatUrl);
 assert.equal(legacy.createIntegrationOperations,operations.createIntegrationOperations);
 assert.equal(legacy.createIntegrations,adapter.createIntegrations);
 const broken=operations.createIntegrationOperations({gh:async args=>args[1]==='user'?{login:'fixture'}:[{full_name:'Example/project'}]});
 await assert.rejects(()=>broken.repositories(),/Respuesta GitHub inesperada/);
});

test('Planning domain, context and persistence use a single compiled implementation',async()=>{
 const domain=await import('../apps/api/dist/modules/planning/domain/plan-validation.js');
 const state=await import('../apps/api/dist/modules/planning/services/planner-state.js');
 const store=await import('../apps/api/dist/modules/planning/repositories/file-planner.store.js');
 const legacy=await import('../apps/api/src/planner.mjs');
 assert.equal(legacy.validatePlan,domain.validatePlan);
 assert.equal(legacy.buildContext,state.buildContext);
 assert.equal(legacy.createPlanner,store.createPlanner);
 assert.throws(()=>domain.validatePlan({contextHash:'fixture',activities:[]},null),/Propuesta no coincide/);
});

test('Planning channel uses the compiled implementation and cancels a missing received proposal',async()=>{
 const compiled=await import('../apps/api/dist/modules/planning/services/planning-channel.js');
 assert.equal(typeof compiled.createPlanningChannel,'function');assert.equal(typeof compiled.callBridge,'function');
 const project={id:'12345678-1234-1234-1234-123456789abc',source:{sha256:'a'.repeat(64)},activities:[{id:'row5'}]};
 const config={github:{repository:'Example/project',branch:'main',baseSha:'b'.repeat(40),workflow:{id:1,path:'.github/workflows/ci.yml'}}};
 const state={phase:'CONTEXT_READY',context:{contextHash:'c'.repeat(64),activities:[{id:'row5'}]}};
 const actions=[];
 const channel=compiled.createPlanningChannel({get:async()=>state,propose:()=>assert.fail('Invalid proposal must not be persisted')},async request=>{
  actions.push(request.action);
  return request.action==='status'?{projectId:project.id,phase:'RECEIVED',contextHash:state.context.contextHash,expiresAt:Date.now()+60000}:null;
 },{generic:true});
 await assert.rejects(()=>channel.sync(project,config),/No se registró o confirmó la propuesta/);
 assert.deepEqual(actions,['status','cancel']);
});

test('Runner infrastructure compiles once, drains actual promises and routes workspace details separately',async()=>{
 const {createDrain}=await import('../apps/api/dist/modules/orchestration/infrastructure/runner-drain.js');
 const {createFileRunnerStore}=await import('../apps/api/dist/modules/orchestration/repositories/file-runner.store.js');
 const general=await import('../apps/api/src/project-runner.mjs');
 assert.equal(createFileRunnerStore,general.createFileRunnerStore);
 const drain=createDrain();let release,finished=false;
 const pending=new Promise(resolve=>{release=resolve});
 assert.equal(drain.track(pending),pending);
 const waiting=drain.wait().then(()=>{finished=true});
 await Promise.resolve();assert.equal(finished,false);
 release();await waiting;assert.equal(finished,true);
 const {createActivityBridge}=await import('../apps/api/dist/modules/orchestration/infrastructure/runner-transport.js');
 const calls=[];
 const bridge=createActivityBridge(async(url,init)=>{calls.push({url,method:init.method,data:JSON.parse(init.body)});return {ok:true,json:async()=>({phase:'NONE'})}});
 assert.deepEqual(await bridge({action:'session-status',projectId:'fixture'}),{phase:'NONE'});
 await bridge({action:'workspace-details',details:{projectId:'fixture'}});
 assert.deepEqual(calls.map(x=>x.url),['http://127.0.0.1:8788/activity-v68','http://127.0.0.1:8788/workspace-details']);
 assert.ok(calls.every(x=>x.method==='POST'));
 const rejected=createActivityBridge(async()=>({ok:false}));
 await assert.rejects(()=>rejected({action:'cancel',projectId:'fixture'}),/MCP no disponible/);
});

test('Runner concurrency serializes writes per project, rejects stale operations and drains rejected queue entries',async()=>{
 const {createRunnerConcurrency}=await import('../apps/api/dist/modules/orchestration/infrastructure/runner-concurrency.js');
 let closed=false;const c=createRunnerConcurrency(()=>closed),other=createRunnerConcurrency(()=>false);
 const id='fixture';let release;const events=[];
 const first=c.serialize(id,async()=>{events.push('first');await new Promise(r=>{release=r});throw Error('fixture rejection')});
 const second=c.serialize(id,()=>{events.push('second');return 42});
 const rejected=assert.rejects(first,/fixture rejection/);
 await c.serialize('other',()=>events.push('other'));
 assert.deepEqual(events,['first','other']);
 release();await rejected;assert.equal(await second,42);
 assert.deepEqual(events,['first','other','second']);
 await Promise.resolve();assert.deepEqual([...c.queuedIds()],[]);
 await c.operation.run({id,generation:c.generation(id)},async()=>{
  assert.equal(c.allowed(id),true);
  assert.equal(c.allowed('other'),false);
  assert.equal(other.allowed(id),false);
  c.invalidate(id);assert.throws(()=>c.requireAllowed(id),/Operación detenida/);
 });
 await c.operation.run({id,generation:c.generation(id)},async()=>{
  assert.equal(c.allowed(id),true);closed=true;assert.equal(c.allowed(id),false);
 });
});

test('General engine uses the compiled TypeScript implementation and rejects a cross-engine durable record',async()=>{
 const {createProjectRunner}=await import('../apps/api/dist/modules/orchestration/services/general-runner.js');
 const compat=await import('../apps/api/src/project-runner.mjs');
 assert.equal(createProjectRunner,compat.createProjectRunner);
 const runner=createProjectRunner('',{storage:{read:async()=>({projectId:'fixture',phase:'STOPPED'}),write:async()=>assert.fail('must not write cross-engine state')},planner:{get:async()=>null},projects:{get:async()=>assert.fail('must not load project')},integrations:{get:async()=>assert.fail('must not load integrations')},bridge:async()=>assert.fail('must not call MCP')});
 await assert.rejects(()=>runner.get('fixture'),/Estado de ejecución general inválido/);
 await runner.close();
});

test('Historical pilot uses the same compiled scope policy in API and MCP and rejects malformed source',async()=>{
 const shared=await import('../packages/contracts/dist/index.mjs');
 const mcp=await import('../apps/mcp/src/taskflow-scope.mjs');
 const domain=await import('../apps/api/dist/modules/orchestration/domain/pilot-verification.js');
 const runner=await import('../apps/api/src/runner-v68.mjs');
 assert.equal(mcp.nextTask,shared.nextTask);assert.equal(mcp.allowedChanges,shared.allowedChanges);
 assert.equal(mcp.validateDependencyReview,shared.validateDependencyReview);
 assert.equal(runner.verifyContracts,domain.verifyContracts);assert.equal(runner.selectActivity,domain.selectActivity);
 assert.equal(domain.verifyContracts(null),false);
 assert.equal(domain.verifyContracts("export interface HealthResponse {status:'ok'}\nexport interface Task {id:string;title:string;completed:boolean}\n/** trim 120 */\nexport interface CreateTaskDto {title:string"),false);
 assert.equal(shared.allowedChanges('T01.001',[null]),false);
});

test('Pilot engine uses the compiled TypeScript implementation and rejects cross-engine durable records',async()=>{
 const {createRunner}=await import('../apps/api/dist/modules/orchestration/services/pilot-runner.js');
 const compat=await import('../apps/api/src/runner-v68.mjs');
 assert.equal(createRunner,compat.createRunner);
 const runner=createRunner('',{storage:{read:async()=>({schema:2,projectId:'fixture',phase:'STOPPED'}),write:async()=>assert.fail('must not write cross-engine state')},planner:{get:async()=>null},projects:{get:async()=>assert.fail('must not load project')},integrations:{get:async()=>assert.fail('must not load integrations')},bridge:async()=>assert.fail('must not call MCP')});
 await assert.rejects(()=>runner.get('fixture'),/Estado de ejecución piloto inválido/);
 await runner.close();
});

test('Historical stopped pilot remains readable without granting execution or synthesizing activity fields',async()=>{
 const {createRunner}=await import('../apps/api/dist/modules/orchestration/services/pilot-runner.js');
 const record={projectId:'fixture',phase:'STOPPED',executionId:'old',proposalHash:'b'.repeat(64),repository:'Example/legacy',base:'a'.repeat(40),branch:'experiment/taskflow-fixture',audit:[]};
 const never=()=>assert.fail('Historical read must not invoke external operations or persist state');
 const runner=createRunner('',{storage:{read:async()=>structuredClone(record),write:async()=>never()},planner:{get:never},projects:{get:never},integrations:{get:never},gh:async()=>never(),bridge:async()=>never(),sequence:true});
 assert.deepEqual(await runner.get('fixture'),record);
 assert.equal(await runner.getSession('fixture'),'NONE');
 assert.equal(await runner.getTicket('fixture'),undefined);
 await assert.rejects(()=>runner.resume({id:'fixture'},{}),/Estado de ejecución piloto inválido/);
 await assert.rejects(()=>runner.start({id:'fixture'},{}),/Estado de ejecución piloto inválido/);
 await runner.close();
});

test('MCP and API share a Node-only planning policy without importing backend implementation',async()=>{
 const common=await import('@agent/contracts');
 const policy=await import('@agent/contracts/planning');
 const apiPolicy=await import('../apps/api/dist/modules/planning/domain/plan-validation.js');
 const legacy=await import('../packages/contracts/src/project-policy.mjs');
 assert.equal(apiPolicy.validatePlan,policy.validatePlan);
 assert.equal(apiPolicy.methodology,policy.methodology);
 assert.equal(legacy.selectGeneral,common.selectGeneral);
 assert.equal(common.validatePlan,undefined);
 assert.equal(common.genericChanges(['src/a.ts'],[null]),false);
 assert.equal(common.validGeneralContext(null),false);
 assert.equal(common.projectEligible(null,null),false);
 const bridge=readFileSync(new URL('../apps/mcp/src/modules/planning/planning-bridge.mts',import.meta.url),'utf8');
 assert.match(bridge,/@agent\/contracts\/planning/);
 assert.doesNotMatch(bridge,/api\/src/);
 const mcp=JSON.parse(readFileSync(new URL('../apps/mcp/package.json',import.meta.url),'utf8'));
 assert.doesNotMatch(mcp.scripts.predev,/build:api/);
 assert.doesNotMatch(mcp.scripts.prestart,/build:api/);
});

test('Nest CLI builds the native entrypoint and the development supervisor launches it directly',()=>{
 const config=JSON.parse(readFileSync(new URL('nest-cli.json',api),'utf8'));
 const build=JSON.parse(readFileSync(new URL('tsconfig.build.json',api),'utf8'));
 const ts=JSON.parse(readFileSync(new URL('tsconfig.json',api),'utf8'));
 const pkg=JSON.parse(readFileSync(new URL('package.json',api),'utf8'));
 assert.equal(config.sourceRoot,'src');assert.equal(config.entryFile,'main');
 assert.equal(config.compilerOptions.tsConfigPath,'tsconfig.build.json');
 assert.equal(config.compilerOptions.deleteOutDir,true);assert.equal(config.compilerOptions.webpack,false);
 assert.equal(build.extends,'./tsconfig.json');assert.equal(ts.compilerOptions.strict,true);
 assert.equal(ts.compilerOptions.module,'NodeNext');assert.equal(pkg.scripts.build,'nest build');
 assert.equal(pkg.scripts.start,'node dist/main.js');assert.equal(pkg.scripts.dev,'nest start --watch');
 const supervisor=readFileSync(new URL('../../scripts/dev.mjs',api),'utf8');
 assert.match(supervisor,/apps\/api\/dist\/main\.js/);assert.doesNotMatch(supervisor,/apps\/api\/src\/main\.mjs/);
 assert.ok(exists('dist/main.js'));
});
test('Native compiled API startup refuses an unactivated state root without leaking configuration',async()=>{
 const {spawnSync}=await import('node:child_process');
 const {mkdtempSync,rmSync,writeFileSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const stateRoot=mkdtempSync(join(tmpdir(),'acc-native-start-'));
 try{
  const fixture='postgresql://acc:fixture_secret_not_for_output@127.0.0.1:5456/acc';
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('dist/main.js',api))],{env:{...process.env,ACC_STATE_ROOT:stateRoot,ACC_DATABASE_URL:fixture},encoding:'utf8',timeout:15000,windowsHide:true});
  assert.ifError(result.error);assert.equal(result.status,1);
  assert.match(result.stderr,/ACC API startup refused/);
  assert.doesNotMatch(result.stdout+result.stderr,/fixture_secret_not_for_output|Código de sesión local/);
  assert.equal(existsSync(join(stateRoot,'postgres-activation.json')),false);
  writeFileSync(join(stateRoot,'postgres-activation.json'),'{invalid marker}');
  const invalid=spawnSync(process.execPath,[fileURLToPath(new URL('dist/main.js',api))],{env:{...process.env,ACC_STATE_ROOT:stateRoot,ACC_DATABASE_URL:fixture},encoding:'utf8',timeout:15000,windowsHide:true});
  assert.ifError(invalid.error);assert.equal(invalid.status,1);
  assert.match(invalid.stderr,/Invalid local activation marker/);
  assert.doesNotMatch(invalid.stdout+invalid.stderr,/fixture_secret_not_for_output|Código de sesión local/);
 }finally{rmSync(stateRoot,{recursive:true,force:true});}
});

test('Legacy HTTP adapter consumes compiled modules directly, without retired internal forwarding files',()=>{
 const paths=["project-import.mjs","project-import.d.mts","planning-channel.mjs","planning-channel.d.mts","runner-drain.mjs","runner-ports.d.mts"];
 for(const p of paths)assert.equal(exists('src/'+p),false,p);
 const source=readFileSync(new URL('src/control-server.mjs',api),'utf8');
 const declarations=readFileSync(new URL('src/control-server.d.mts',api),'utf8');
 for(const p of ["projects/repositories/file-project.store","projects/services/project-import.service","planning/repositories/file-planner.store","planning/services/planning-channel","orchestration/services/pilot-runner","orchestration/services/general-runner","integrations/repositories/file-integration.store"])assert.ok(source.includes("'../dist/modules/"+p+".js'"),p);
 assert.doesNotMatch(source,/from '\.\/(?:project-workspace|project-import|planner|planning-channel|runner-v68|project-runner|integrations)\.mjs'/);
 assert.doesNotMatch(declarations,/from '\.\/(?:project-workspace|integrations|planner|planning-channel)\.mjs'/);
});
