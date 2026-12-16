import test from 'node:test';
import assert from 'node:assert/strict';
import {visualScenarios} from '../scripts/visual-gate.mjs';
import {visualViewports,validVisualEvidence,requiresVisualGate} from '@agent/contracts';
test('visual scenarios are bounded declarative keyboard inputs and initial is mandatory',()=>{
 assert.deepEqual(visualScenarios(null),[{id:'initial',keys:[]}]);
 assert.equal(visualScenarios({schema:1,scenarios:[{id:'iva',keys:['1','i']}]}).length,2);
 for(const s of [{id:'initial',keys:['1']},{id:'test',keys:['javascript:evil']},{id:'../x',keys:['1']},{id:'test',keys:['1'],url:'http://example.com'}])assert.throws(()=>visualScenarios({schema:1,scenarios:[s]}));
 assert.equal(requiresVisualGate(['prototipo/design/maqueta.html']),true);
 assert.equal(requiresVisualGate(['src/app.ts']),false);
 assert.equal(requiresVisualGate(undefined),false);
 assert.equal(requiresVisualGate(null),false);
});
test('strict visual evidence requires all three viewports with zero differing pixels',()=>{
 const proof={schema:1,artifactId:'12345678-1234-1234-1234-123456789abc',results:visualViewports.map(v=>({scenario:'initial',...v,differentPixels:0,totalPixels:v.width*v.height}))};
 assert.equal(validVisualEvidence(proof),true);
 const mismatch=structuredClone(proof);mismatch.results[0].differentPixels=1;
 assert.equal(validVisualEvidence(mismatch),false);assert.equal(validVisualEvidence(mismatch,false),true);
 assert.equal(validVisualEvidence({...proof,results:proof.results.slice(1)}),false);
 assert.equal(validVisualEvidence({...proof,results:[...proof.results,proof.results[0]]}),false);
});
