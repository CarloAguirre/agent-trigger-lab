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
 const compatImport=await import('../apps/api/src/project-import.mjs');
 assert.equal(domain.parseEDT,compat.parseEDT);assert.equal(domain.buildProjectSnapshot,compat.buildProjectSnapshot);
 assert.equal(service.readProjectWorkbook,compatImport.readProjectWorkbook);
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
