import test from 'node:test';
import assert from 'node:assert/strict';
import {eligiblePilot,PILOT_EDT,PILOT_TARGETS} from '../packages/contracts/src/pilot-targets.mjs';
import {createPlanningBridge} from '../apps/mcp/src/planning-bridge.mjs';
import {createActivityBridge} from '../apps/mcp/src/activity-bridge.mjs';
test('v6.10.1 exact repository/base binding across both bridges',()=>{
 const projectId='12345678-1234-1234-1234-123456789abc';
 const project={source:{sha256:PILOT_EDT},activities:Array.from({length:6},()=>({}))};
 for(const [name,sha] of Object.entries(PILOT_TARGETS)){
  const g={repository:name,baseSha:sha,branch:'main'};
  assert.equal(eligiblePilot(project,g),true);
  assert.equal(eligiblePilot(project,{...g,baseSha:'a'.repeat(40)}),false);
  assert.equal(eligiblePilot(project,{...g,repository:'other/repo'}),false);
  const p=createPlanningBridge();const context={projectId,contextHash:'a'.repeat(64),edtSha:PILOT_EDT,repository:{name,sha,branch:'main'},activities:project.activities};
  assert.throws(()=>p.admin({action:'start',context:{...context,repository:{...context.repository,sha:'a'.repeat(40)}}}));
  const plan=p.admin({action:'start',context});assert.equal(p.claim(plan.ticket).repository.name,name);
  const b=createActivityBridge(),c={projectId,edtSha:PILOT_EDT,repository:name,base:sha,branch:'experiment/taskflow-'+projectId,wbs:'T01.001',path:'packages/contracts/src/index.ts',expiresAt:Date.now()+600000};
  assert.throws(()=>b.admin({action:'start',context:{...c,base:'a'.repeat(40)}}));
  const job=b.admin({action:'start',context:c}),session=b.sessionCall({action:'arm',code:job.ticket});
  assert.equal(session.repository,name);assert.equal(b.sessionCall({action:'poll',code:session.token}).repository,name);assert.equal(b.claim(job.ticket).repository,name);
 }
});
