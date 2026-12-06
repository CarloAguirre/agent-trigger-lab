import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {workspaceReactBundle} from '../apps/mcp/src/workspace-react.mjs';
test('Typed roadmap remains bundled for the MCP host and keeps snapshot scope binding',()=>{
 const read=name=>readFileSync(new URL('../apps/web/src/'+name,import.meta.url),'utf8');
 assert.match(read('Projects.jsx'),/from '\.\/Projects\.tsx'/);
 assert.match(read('workspace-roadmap.jsx'),/import '\.\/workspace-roadmap\.tsx'/);
 assert.match(read('modules/workspace/domain/snapshots.ts'),/details\.projectId===view\.projectId&&details\.proposalHash===view\.proposalHash&&details\.repository===view\.repository/);
 assert.ok(workspaceReactBundle().includes('renderWorkspaceRoadmap'));
});
