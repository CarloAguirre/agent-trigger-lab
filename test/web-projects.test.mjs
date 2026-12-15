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

test('Project pages keep creation in the topbar, execution diagnostics collapsed, and per-activity roadmap state',()=>{
 const read=name=>readFileSync(new URL('../apps/web/src/'+name,import.meta.url),'utf8');
 const list=read('modules/projects/pages/ProjectList.tsx'),detail=read('modules/projects/pages/ProjectDetail.tsx'),roadmap=read('modules/projects/components/Roadmap.tsx');
 assert.doesNotMatch(list,/Nuevo proyecto|onNew/);
 assert.match(read('app/layouts/Topbar.tsx'),/onClick=\{onNew\}>\+ Nuevo proyecto/);
 assert.match(read('app/App.tsx'),/<ProjectList items=\{projects\} onOpen=\{open\}\/>/);
 assert.equal(detail.split('<UnifiedRunnerNotice runner={runner}/>').length,2);
 const diagnostics=detail.indexOf('<details className="project-diagnostics">');
 assert.ok(diagnostics>=0);
 assert.ok(detail.indexOf('<UnifiedRunnerNotice runner={runner}/>')>diagnostics);
 assert.match(detail,/<UnifiedLaunchControls /);
 assert.doesNotMatch(roadmap,/Actividades del proyecto ·|Planificación técnica incorporada a las actividades/);
 assert.match(roadmap,/activityExecution\(a,roadmapActivity\(a,planner.state,planner.current\),runner.state\)/);
 assert.match(roadmap,/aria-label="Buscar actividades"/);
});

test('Project heading aligns compact controls on the right and retains execution gates',()=>{
 const read=name=>readFileSync(new URL('../apps/web/src/'+name,import.meta.url),'utf8');
 const detail=read('modules/projects/pages/ProjectDetail.tsx'),controls=read('modules/orchestration/components/UnifiedLaunchControls.tsx'),css=read('style.css');
 assert.match(detail,/<div className="project-heading"><Heading/);
 assert.match(detail,/runnerPhase=\{runner.state\?\.phase\}/);
 assert.match(css,/\.project-heading \.page-head>\.actions\{[^}]*margin-left:auto;justify-content:flex-end/);
 assert.match(css,/\.project-launch-actions\{[^}]*justify-content:flex-end;flex-wrap:wrap/);
 assert.match(controls,/<Badge>\{phaseLabel\}<\/Badge>/);
 assert.match(controls,/HUMAN_REQUIRED:'Validación humana'/);
 assert.match(controls,/cd\.enabled&&\(eligible\|\|!!launch\.status\)/);
 assert.doesNotMatch(controls,/<span[^>]*>\{blockedReason\}<\/span>|CD local · VS Code conectado/);
 assert.match(controls,/disabled=\{!launch\.status\|\|launch\.busy\}/);
 assert.match(controls,/disabled=\{!launch\.ready\|\|launch\.busy\|\|\(!launch\.status&&\(!eligible\|\|!cd\.ready\)\)\|\|\(!!launch\.status&&!launch\.prompt\)\}/);
});

test('Agent settings live only in Integrations; Play consumes the same selected profile',()=>{const read=name=>readFileSync(new URL('../apps/web/src/'+name,import.meta.url),'utf8');const detail=read('modules/projects/pages/ProjectDetail.tsx'),controls=read('modules/orchestration/components/UnifiedLaunchControls.tsx'),integrations=read('modules/integrations/components/Integrations.tsx'),card=read('modules/integrations/components/AgentConnection.tsx');assert.match(detail,/executionSettings=\{executionSettings\}/);assert.match(detail,/launch=\{launch\} profile=\{profile\}/);assert.match(integrations,/<AgentConnection settings=\{executionSettings\}/);assert.match(card,/aria-label="Agente de ejecución"/);assert.doesNotMatch(controls,/<select|type="checkbox"|workspaceMissing/);assert.doesNotMatch(card,/<input[^>]*type="text"|placeholder="C:/);assert.match(controls,/launch\.issue\(\{profile\}\)/)});

test('Claude Play requires linked local workspace and the Integrations card describes connector pairing',()=>{const read=name=>readFileSync(new URL('../apps/web/src/'+name,import.meta.url),'utf8');assert.match(read('modules/orchestration/components/UnifiedLaunchControls.tsx'),/isClaude\|\|profile.localCd/);const card=read('modules/integrations/components/AgentConnection.tsx');assert.match(card,/ACC: Connect local repository/);assert.match(card,/connection.connected/);assert.doesNotMatch(card,/workspace temporal/);});

test('Activity journal follows the newest rows by default and permits pausing and resuming',()=>{
 const source=readFileSync(new URL('../apps/web/src/modules/projects/components/ActivityLog.tsx',import.meta.url),'utf8');
 assert.match(source,/\[follow,setFollow\]=useState\(true\)/);
 assert.match(source,/if\(follow&&el\)el\.scrollTop=el\.scrollHeight\},\[rows,follow\]/);
 assert.match(source,/ref=\{viewport\} className="activity-log-events"/);
 assert.match(source,/onClick=\{\(\)=>setFollow\(v=>!v\)\}/);
});
