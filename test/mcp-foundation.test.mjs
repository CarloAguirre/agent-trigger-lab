import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tools} from '../apps/mcp/src/protocol/catalog.mjs';
import * as assets from '../apps/mcp/src/resources/assets.mjs';
test('MCP catalog preserves the public tool and resource inventory',()=>{
 const names=['get_project_plan_context_v7','submit_project_plan_v7','open_project_runner_v7','open_project_conversation_panel_v72','open_project_workspace_v73','open_project_workspace_v74','control_project_session_v7','get_project_activity_v7','open_taskflow_runner_v6102','control_taskflow_session_v6102','get_taskflow_activity_v68','get_taskflow_plan_context_v67','submit_taskflow_plan_v67','get_repair_v62','get_repair_v61','ci_probe_v5','get_ci_report_v5','persistence_probe_v4','persistence_probe_ping','event_probe_v3','render_probe','open_trigger_lab','get_latest_report'];
 assert.deepEqual(tools.map(t=>t.name),names);
 const uris=new Set(Object.entries(assets).filter(([k])=>k==='uri'||k.endsWith('Uri')).map(([,v])=>v));
 assert.equal(uris.size,10);
 for(const t of tools){
  assert.equal(t.inputSchema.additionalProperties,false);
  if(t._meta?.ui?.resourceUri)assert.ok(uris.has(t._meta.ui.resourceUri));
 }
 assert.ok(assets.detailWorkspaceHtml.includes('renderWorkspaceRoadmap'));
});
test('MCP bridges use public shared contract paths, not internal source modules',()=>{
 for(const name of ['server.mjs','modules/execution/activity-bridge.mts','modules/planning/planning-bridge.mts']){
  const source=readFileSync(new URL('../apps/mcp/src/'+name,import.meta.url),'utf8');
  assert.doesNotMatch(source,/from ['"][^'"]*packages\/contracts\/src\//);
 }
});
