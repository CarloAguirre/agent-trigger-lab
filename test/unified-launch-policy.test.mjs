import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,methodology} from '@agent/contracts/planning';
import {issueUnifiedGrant,evaluateUnifiedProposal,validateUnifiedScope,withinUnifiedScope,UNIFIED_LAUNCH_TTL} from '../apps/api/dist/modules/orchestration/domain/unified-launch-policy.js';
const now=10000;
function fixture(){
 const snapshot={schema:2,projectId:'12345678-1234-1234-1234-123456789abc',projectName:'Synthetic',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths:['src/existing.ts']},methodology,activities:[{id:'a',scope:'DEVELOPMENT'},{id:'b',scope:'DEVELOPMENT'},{id:'qa',scope:'EXTERNAL'}],assumptions:[],stages:[]};
 const context={...snapshot,contextHash:hash(snapshot)};
 const proposal={contextHash:context.contextHash,activities:context.activities.map((a,i)=>({id:a.id,mode:i===2?'EXTERNAL':'AGENT',objective:'Work',dependencies:i?[context.activities[i-1].id]:[],acceptance:['Observed behavior'],validation:'Build and CI',blockers:i===1?['External approval']:[],principles:['prove-it-works'],paths:i===2?[]:[i===0?'src/new.ts':'src/existing.ts']}))};
 return {context,proposal,scope:{files:['README.md'],directories:['src'],maxAgentActivities:2}};
}
test('One Play can bind an exact context and authorize a proposal within operator-selected scope',()=>{
 const {context,proposal,scope}=fixture(),grant=issueUnifiedGrant(context,scope,now);
 scope.directories.push('other');assert.deepEqual(grant.scope.directories,['src']);
 assert.equal(grant.expiresAt,now+UNIFIED_LAUNCH_TTL);
 const {plan,decision}=evaluateUnifiedProposal(grant,context,proposal,now+1);
 assert.equal(plan.proposalHash,hash(proposal));assert.deepEqual(decision.agentActivityIds,['a','b']);
 assert.deepEqual(decision.humanActivityIds,['b','qa']);
 assert.equal(plan.activities[1].blockers[0],'External approval');
 assert.equal(withinUnifiedScope(grant.scope,'src/new.ts'),true);
 assert.equal(withinUnifiedScope(grant.scope,'src-other/new.ts'),false);
});
test('Unified grant rejects scope expansion, protected files, invalid limits and stale context',()=>{
 const {context,proposal,scope}=fixture(),grant=issueUnifiedGrant(context,scope,now);
 for(const path of ['other/a.ts','src-other/a.ts','src/.env','src/.github/workflows/ci.yml','src/../a.ts','src/private.key','src/AGENTS.md']){
  const bad=structuredClone(proposal);bad.activities[0].paths=[path];assert.throws(()=>evaluateUnifiedProposal(grant,context,bad,now));
 }
 for(const invalid of [{...scope,directories:['.']},{...scope,files:[],directories:[]},{...scope,maxAgentActivities:0},{...scope,maxAgentActivities:101},{...scope,extra:true},{...scope,files:['.env']},{...scope,directories:['src','src']}])assert.throws(()=>validateUnifiedScope(invalid));
 assert.throws(()=>evaluateUnifiedProposal({...grant,scope:{...scope,maxAgentActivities:1}},context,proposal,now));
 assert.throws(()=>evaluateUnifiedProposal(grant,context,proposal,grant.expiresAt));
 assert.throws(()=>evaluateUnifiedProposal(grant,context,proposal,now-1));
 assert.throws(()=>evaluateUnifiedProposal(grant,{...context,projectName:'changed'},proposal,now));
 for(const patch of [{repository:'Other/sandbox'},{workflowId:6},{workflowPath:'.github/workflows/other.yml'},{baseSha:'c'.repeat(40)},{developmentBranch:'main'},{methodologyCommit:'d'.repeat(40)}])assert.throws(()=>evaluateUnifiedProposal({...grant,...patch},context,proposal,now));
 const {contextHash,...snapshot}=context;const changed={...snapshot,methodology:{...methodology,commit:'f'.repeat(40)}};
 assert.throws(()=>issueUnifiedGrant({...changed,contextHash:hash(changed)},scope,now));
});
