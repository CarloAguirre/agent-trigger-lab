import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceDetails,validWorkspaceDetails} from '../packages/contracts/src/workspace-details.mjs';
const project={activities:[{id:'alpha',wbs:'A-1',title:'Implementar',role:'Dev',team:'Desarrollo',hours:4,roleHours:4,row:2,source:'EDT',description:'Detalle',secret:'not projected'}]};
const plan={activities:[{id:'alpha',mode:'AGENT',objective:'Objetivo',dependencies:[],acceptance:['Resultado'],validation:'CI',blockers:[],principles:['prove-it-works'],paths:['src/a.ts']}]};
const state={projectId:'12345678-1234-1234-1234-123456789abc',proposalHash:'a'.repeat(64),repository:'Example/sample',token:'not projected'};
test('detail projection preserves reviewed fields without credentials or arbitrary source properties',()=>{
 const d=workspaceDetails(project,plan,state);assert.equal(validWorkspaceDetails(d),true);
 assert.equal(d.activities[0].hours,4);assert.equal(d.activities[0].description,'Detalle');assert.deepEqual(d.activities[0].plan.paths,['src/a.ts']);assert.ok(!JSON.stringify(d).includes('not projected'));
 const bad=structuredClone(d);bad.activities[0].plan.paths=['.env'];assert.equal(validWorkspaceDetails(bad),false);
 const wrong=structuredClone(d);wrong.activities[0].plan.dependencies=['unreviewed'];assert.equal(validWorkspaceDetails(wrong),false);
 assert.equal(validWorkspaceDetails({...d,token:'secret'}),false);
});
