import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceView,validWorkspaceView} from '@agent/contracts/workspace-view';
import {activityExecution} from '../apps/web/src/modules/orchestration/domain/runner-view.ts';
const id='12345678-1234-1234-1234-123456789abc',project={name:'Synthetic',activities:[{id:'alpha',wbs:'T01',title:'First'}]},plan={activities:[{id:'alpha',mode:'AGENT'}]};
const state={projectId:id,proposalHash:'a'.repeat(64),repository:'Example/sandbox',branch:'experiment/project-'+id,phase:'WAITING_CI',activityId:'alpha',conclusion:'success',commit:'b'.repeat(40),runId:'1',localCd:null,history:[]};
const pass={jobId:id,commit:state.commit,runId:'1',profile:'npm-build-test',at:new Date().toISOString(),status:'PASS',steps:['fetch','checkout','install','build','test'].map(name=>({name,exitCode:0,durationMs:1}))};
test('CD projection distinguishes pending, passed and failed without altering historical view shape',()=>{
 const pending=workspaceView(project,plan,state);assert.equal(pending.activities[0].localCd,'PENDING');assert.ok(validWorkspaceView(pending));
 assert.equal(activityExecution({id:'alpha'},{status:'Pendiente'},state).status,'Validando CD local');
 const passed=workspaceView(project,plan,{...state,phase:'HUMAN_REQUIRED',history:[{activityId:'alpha',conclusion:'success',commit:state.commit,runId:'1',localCd:pass}]});
 assert.equal(passed.activities[0].localCd,'PASS');assert.ok(validWorkspaceView(passed));
 assert.equal(activityExecution({id:'alpha'},{status:'Pendiente'},{...state,history:[{activityId:'alpha',conclusion:'success',localCd:pass}]}).status,'CI y CD aprobados');
 const old=workspaceView(project,plan,{...state,localCd:undefined,conclusion:null});assert.ok(!Object.hasOwn(old.activities[0],'localCd'));assert.ok(validWorkspaceView(old));
 const invalid=structuredClone(pending);invalid.activities[0].localCd='arbitrary';assert.ok(!validWorkspaceView(invalid));
});
