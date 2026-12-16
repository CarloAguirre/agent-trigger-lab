
import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,methodology} from '@agent/contracts/planning';
import {requiresVisualGate} from '@agent/contracts';
import {deriveUnifiedScope,issueUnifiedGrant,evaluateUnifiedProposal} from '../apps/api/dist/modules/orchestration/domain/unified-launch-policy.js';
import {prevalidateClaudePlan} from '../apps/mcp/dist/modules/claude/plan-prevalidation.mjs';
// Real target inventory from tester_agent_lab main at a6934a4. Offline fixture:
// no paid model, no network, no changes to the target, no generated approval.
const repository={name:'CarloAguirre/tester_agent_lab',branch:'main',sha:'a6934a42b026a187c883e871848f33b72e59f678',workflow:{id:123,name:'CI',path:'.github/workflows/ci.yml'},paths:[
 '.gitignore','README.md','apps/api/package.json','apps/api/src/app.ts','apps/api/src/main.ts','apps/api/test/health.test.mjs','apps/api/tsconfig.json','apps/web/index.html','apps/web/package.json','apps/web/src/App.tsx','apps/web/src/api/health.ts','apps/web/src/main.tsx','apps/web/tsconfig.json','apps/web/vite.config.ts','package.json','packages/contracts/package.json','packages/contracts/src/index.ts','packages/contracts/tsconfig.json','prototipo/Kalculadora.pdf','prototipo/design/DESIGN.md.docx','prototipo/design/casos-de-uso.md.docx','prototipo/design/maqueta.html','prototipo/design/tokens.json','prototipo/design/ui-kit.html','prototipo/design/wireflow.md.docx','prototipo/k-Calc · Maqueta v1.html','prototipo/visual-checks.json','tsconfig.base.json']};
const tasks=[
 ['Definir comportamiento y contratos de cálculo','Tech Lead',[],['packages/contracts/src/index.ts']],
 ['Implementar motor aritmético y comercial','Backend Developer',[0],['apps/api/src/app.ts','apps/api/src/calculation.ts','apps/api/test/calculation.test.mjs']],
 ['Construir interfaz y operación manual','Frontend Developer',[0],['apps/web/index.html','apps/web/src/App.tsx','apps/web/src/calculator.css']],
 ['Implementar historial y reutilización de resultados','Frontend Developer',[2],['apps/web/src/history.ts','apps/web/src/App.tsx','apps/web/src/calculator.css']],
 ['Incorporar dictado y lectura del resultado','Frontend Developer',[2],['apps/web/src/voice.ts','apps/web/src/App.tsx','apps/web/src/calculator.css']],
 ['Integrar experiencia completa de cálculo','Fullstack Developer',[1,3,4],['apps/web/src/api/calculation.ts','apps/web/src/App.tsx','apps/api/src/app.ts','apps/web/src/calculator.css']],
 ['Verificar fidelidad funcional y visual','QA Developer',[5],['apps/web/index.html','apps/web/src/App.tsx','apps/web/src/calculator.css','apps/web/src/history.ts','apps/web/src/voice.ts','apps/web/src/api/calculation.ts','apps/api/src/app.ts','apps/api/src/calculation.ts','apps/api/test/calculation.test.mjs']]
];
const activities=tasks.map(([title,role],i)=>({id:'activity-'+(i+1),wbs:'KC.00'+(i+1),row:i+5,title,role,scope:'DEVELOPMENT',stage:'Development',description:title}));
const snapshot={schema:2,projectId:'12345678-1234-1234-1234-123456789abc',projectName:'k-Calc fixture',edtSha:'a'.repeat(64),repository,methodology,activities,assumptions:[],stages:[]};
const context={...snapshot,contextHash:hash(snapshot)};
const proposal={contextHash:context.contextHash,activities:tasks.map(([objective,role,deps,paths],i)=>({id:activities[i].id,mode:'AGENT',objective,dependencies:deps.map(d=>activities[d].id),acceptance:['Comportamiento verificable según el prototipo y EDT'],validation:'Build y test; comparación visual al cierre',blockers:[],principles:['prove-it-works','boundary-discipline'],paths}))};
test('k-Calc real inventory supports all seven activities in both local and server validators without Claude',()=>{
 const scope=deriveUnifiedScope(context);
 assert.deepEqual(scope.directories,['apps/api/src','apps/api/test','apps/web/src','packages/contracts/src']);
 assert.ok(scope.files.includes('apps/web/index.html'));
 assert.equal(scope.maxAgentActivities,7);
 assert.equal(requiresVisualGate(repository.paths),true);
 const local=prevalidateClaudePlan({context,scope},proposal);
 const server=evaluateUnifiedProposal(issueUnifiedGrant(context,scope,10000),context,proposal,10001);
 assert.deepEqual(local,server.plan);assert.equal(server.decision.agentActivityIds.length,7);assert.deepEqual(server.decision.humanActivityIds,[]);
 assert.equal(local.order.at(-1),activities[6].id);
 const invalid=structuredClone(proposal);invalid.activities[6].paths.push('prototipo/design/maqueta.html');
 assert.throws(()=>prevalidateClaudePlan({context,scope},invalid));
 assert.throws(()=>evaluateUnifiedProposal(issueUnifiedGrant(context,scope,10000),context,invalid,10001));
});
