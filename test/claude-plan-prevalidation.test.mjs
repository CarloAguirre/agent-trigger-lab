import test from 'node:test';
import assert from 'node:assert/strict';
import {prevalidateClaudePlan,planningContractInstruction,planningRejectionReason} from '../apps/mcp/dist/modules/claude/plan-prevalidation.mjs';
import {methodology} from '@agent/contracts/planning';
const context={schema:2,contextHash:'a'.repeat(64),activities:[{id:'activity-1',scope:'DEVELOPMENT',role:'Tech Lead'}],methodology};
const input={context,scope:{files:[],directories:['apps/api/src'],maxAgentActivities:1}};
const plan={contextHash:context.contextHash,activities:[{id:'activity-1',mode:'AGENT',objective:'Contratos de cálculo',dependencies:[],acceptance:['Contrato verificable'],validation:'Build y test',blockers:[],principles:['prove-it-works'],paths:['apps/api/src/app.ts']}]};
test('Tech Lead can be AGENT and valid proposal is preserved without normalization',()=>{
 assert.deepEqual(prevalidateClaudePlan(input,plan).order,['activity-1']);
 assert.match(planningContractInstruction,/Tech Lead/);
});
test('strict local prevalidation exposes only safe specific rejection reasons',()=>{
 const variants=[
  [{principles:['unreviewed']},'Principios no auditados'],
  [{acceptance:Array(13).fill('x')},'Criterios o impedimentos inválidos'],
  [{objective:'x'.repeat(2001)},'Objetivo, validación o dependencias inválidas'],
  [{paths:['prototipo/design/maqueta.html']},'Alcance de archivos inválido; solo AGENT puede declarar rutas exactas'],
  [{paths:['apps/web/src/App.tsx']},'Claude plan outside ACC scope']
 ];
 for(const [patch,message] of variants){const proposal=structuredClone(plan);Object.assign(proposal.activities[0],patch);assert.throws(()=>prevalidateClaudePlan(input,proposal),e=>planningRejectionReason(e)===message)}
 assert.equal(planningRejectionReason(Error('arbitrary sensitive text')),null);
});
