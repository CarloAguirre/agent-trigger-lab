import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Launch and detail modals share typed implementation and retain explicit confirmation wording',()=>{
 const read=name=>readFileSync(new URL('../apps/web/src/'+name,import.meta.url),'utf8');
 assert.match(read('LaunchModal.jsx'),/from '\.\/LaunchModal\.tsx'/);
 assert.match(read('ActivityDetailModal.jsx'),/from '\.\/ActivityDetailModal\.tsx'/);
 const launch=read('modules/orchestration/components/LaunchModal.tsx')+read('modules/orchestration/domain/planning-request.ts'),detail=read('modules/workspace/components/ActivityDetailModal.tsx');
 assert.match(launch,/Copiar el texto no inicia la ejecución/);
 assert.match(launch,/No autorices ni inicies desarrollo/);
 assert.match(detail,/CI aprobado no sustituye la aceptación funcional humana/);
 assert.match(detail,/Sin escritura autorizada/);
});
