import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceView,validWorkspaceView} from '@agent/contracts/workspace-view';
import {workspaceDetails,validWorkspaceDetails} from '@agent/contracts/workspace-details';
test('Shared workspace DTO validators reject non-string identifiers, unreviewed paths and extra fields',()=>{
 const id='12345678-1234-1234-1234-123456789abc',state={projectId:id,proposalHash:'a'.repeat(64),repository:'owner/repo',branch:'experiment/project-'+id,phase:'NEXT_READY',base:'b'.repeat(40)};
 const project={name:'Synthetic',activities:[{id:'a',wbs:'T1',title:'Work',role:'Dev',team:'Development',hours:0,roleHours:0,row:2,source:'EDT',description:'Synthetic'}]};
 const plan={activities:[{id:'a',mode:'AGENT',objective:'Work',dependencies:[],acceptance:['Test'],validation:'CI',blockers:[],principles:['prove-it-works'],paths:['src/a.ts']}]};
 const view=workspaceView(project,plan,state,1),details=workspaceDetails(project,plan,state);
 assert.equal(validWorkspaceView(view),true);assert.equal(validWorkspaceDetails(details),true);assert.equal(details.activities[0].hours,0);
 const wrong=structuredClone(view);wrong.activities[0].runId=123;
 assert.equal(validWorkspaceView(wrong),false);
 assert.equal(validWorkspaceView({...view,ticket:'secret'}),false);
 const bad=structuredClone(details);bad.activities[0].plan.paths=['.env'];
 assert.equal(validWorkspaceDetails(bad),false);
 const cycle=structuredClone(details);cycle.activities[0].plan.dependencies=['a'];
 assert.equal(validWorkspaceDetails(cycle),false);
 assert.equal(validWorkspaceDetails({...details,extra:true}),false);
});
