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
