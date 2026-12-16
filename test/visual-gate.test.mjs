import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {visualScenarios,visualFailure,visualActivity,stableVisualCapture} from '../scripts/visual-gate.mjs';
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
test('visual diagnostics distinguish runtime stage and never expose arbitrary errors',()=>{
 assert.equal(visualFailure('port-3001',Object.assign(new Error('arbitrary path'),{code:'EADDRINUSE'})),'VISUAL_ERROR port-3001 | Port already in use');
 assert.equal(visualFailure('reference',Error('Visual font or stylesheet unavailable')),'VISUAL_ERROR reference | Visual font or stylesheet unavailable');
 assert.equal(visualFailure('malicious stage',Error('secret token')),'VISUAL_ERROR input | Unexpected browser or runtime error');
});
test('strict visual evidence requires all three viewports with zero differing pixels',()=>{
 const proof={schema:1,artifactId:'12345678-1234-1234-1234-123456789abc',results:visualViewports.map(v=>({scenario:'initial',...v,differentPixels:0,totalPixels:v.width*v.height}))};
 assert.equal(validVisualEvidence(proof),true);
 const mismatch=structuredClone(proof);mismatch.results[0].differentPixels=1;
 assert.equal(validVisualEvidence(mismatch),false);assert.equal(validVisualEvidence(mismatch,false),true);
 assert.equal(validVisualEvidence({...proof,results:proof.results.slice(1)}),false);
 assert.equal(validVisualEvidence({...proof,results:[...proof.results,proof.results[0]]}),false);
});

test('visual capture waits for post-key requests and rejects a transient screenshot',async()=>{
 let time=0,captures=0;const page=new EventEmitter(),request={};
 page.evaluate=async()=>{};page.screenshot=async()=>{captures++;return Buffer.from(captures===1?'transient':'settled')};
 const activity=visualActivity(page,()=>time);activity.mark();page.emit('request',request);
 const wait=async ms=>{time+=ms;if(time>=300)page.emit('requestfinished',request)};
 const result=await stableVisualCapture(page,activity,{now:()=>time,wait});
 assert.equal(result.toString(),'settled');assert.equal(captures,4);assert.ok(time>=1950);
});
test('unstable page cannot produce a passing screenshot by choosing the best frame',async()=>{
 let time=0,captures=0;const page=new EventEmitter();page.evaluate=async()=>{};page.screenshot=async()=>Buffer.from(String(++captures));
 const activity=visualActivity(page,()=>time);
 await assert.rejects(stableVisualCapture(page,activity,{now:()=>time,wait:async ms=>{time+=ms}}),/Visual state did not stabilize/);
 assert.ok(captures>2);
 assert.equal(visualFailure('actual',Error('Visual state did not stabilize')),'VISUAL_ERROR actual | Visual state did not stabilize');
});
test('new network activity during the screenshot pair invalidates the pair',async()=>{
 let time=0,captures=0;const page=new EventEmitter();page.evaluate=async()=>{};
 const activity=visualActivity(page,()=>time);
 page.screenshot=async()=>{captures++;if(captures===2){const req={};page.emit('request',req);page.emit('requestfinished',req)}return Buffer.from('same')};
 await stableVisualCapture(page,activity,{now:()=>time,wait:async ms=>{time+=ms}});
 assert.equal(captures,4);
});
