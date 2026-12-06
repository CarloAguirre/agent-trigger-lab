import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Unified planning preview is explicit and the private process key is not forwarded to Vite or ngrok',()=>{
 const dev=read('scripts/dev.mjs');
 assert.match(dev,/process\.argv\.includes\('--unified-preview'\)/);
 assert.match(dev,/unifiedPreview\?randomBytes\(32\)\.toString\('hex'\):undefined/);
 assert.match(dev,/delete env\.ACC_UNIFIED_BRIDGE_KEY;delete env\.ACC_UNIFIED_PREVIEW/);
 assert.match(dev,/unifiedKey&&\(name==='API'\|\|name==='MCP'\)/);
 assert.match(dev,/unifiedPreview&&name==='WEB'/);
 for(const path of ['apps/api/src/bootstrap.ts','apps/mcp/src/main.mts'])assert.match(read(path),/delete process\.env\.ACC_UNIFIED_BRIDGE_KEY/);
 assert.doesNotMatch(read('apps/web/vite.config.mjs'),/ACC_UNIFIED_BRIDGE_KEY/);
 assert.match(read('apps/web/src/modules/projects/pages/ProjectDetail.tsx'),/unifiedPreviewEnabled&&planner\.state===null&&runner\.state===null/);
 const component=read('apps/web/src/modules/orchestration/components/UnifiedLaunchControls.tsx');
 assert.match(component,/No autorizo cambios de repositorio/);
 assert.doesNotMatch(read('apps/web/src/modules/orchestration/hooks/useUnifiedLaunch.ts'),/localStorage|sessionStorage/);
});
