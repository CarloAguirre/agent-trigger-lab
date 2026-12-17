import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {visualScenarios,visualFailure,visualActivity,stableVisualCapture,applyVisualKeys,assertVisualScenario,visualFontCache} from '../scripts/visual-gate.mjs';
import {visualViewports,validVisualEvidence,requiresVisualGate,visualSummary} from '@agent/contracts';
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

test('new policy requires every nonzero pair to be repeated, preserves worst observation and both limits',()=>{
 const results=visualViewports.flatMap(v=>['initial','arithmetic','iva','discount','division-error','shortcuts'].map(scenario=>({scenario,...v,totalPixels:v.width*v.height,differentPixels:0})));
 const counts={'division-error:1440':8,'shortcuts:1440':25,'arithmetic:768':14,'iva:768':15,'discount:768':15,'division-error:390':5};
 for(const r of results)r.differentPixels=counts[r.scenario+':'+r.width]??0;
 const proof={schema:2,artifactId:'12345678-1234-1234-1234-123456789abc',results,rechecks:results.filter(r=>r.differentPixels).map(r=>({scenario:r.scenario,width:r.width,referencePixels:0,actualPixels:0,differentPixels:r.differentPixels}))};
 assert.equal(validVisualEvidence(proof),true);assert.equal(visualSummary(proof).differentPixels,82);
 assert.equal(validVisualEvidence({...proof,rechecks:[]}),false);
 const individual=structuredClone(proof);individual.rechecks.find(r=>r.width===1440&&r.scenario==='shortcuts').differentPixels=26;
 assert.equal(validVisualEvidence(individual),false);assert.equal(validVisualEvidence(individual,false),true);
 const global=structuredClone(proof);for(const r of global.results)r.differentPixels=Math.floor(r.totalPixels*20/1e6);
 global.rechecks=global.results.map(r=>({scenario:r.scenario,width:r.width,referencePixels:0,actualPixels:0,differentPixels:0}));
 assert.equal(visualSummary(global).failed.length,0);assert.equal(visualSummary(global).globalPass,false);assert.equal(validVisualEvidence(global),false);
 const unstable=structuredClone(proof);unstable.rechecks.find(r=>r.width===390).referencePixels=7;assert.equal(validVisualEvidence(unstable),false);
});
test('shortcuts sends semantic question mark and requires a visible open dialog',async()=>{
 const keys=[];let visible=false,count=0;
 const page={keyboard:{press:async k=>keys.push(k)},locator:s=>{assert.equal(s,'dialog[open]');return {count:async()=>count,first:()=>({isVisible:async()=>visible})}}};
 const scenario={id:'shortcuts',keys:['Shift+/']};
 await applyVisualKeys(page,scenario);assert.deepEqual(keys,['?']);
 await assert.rejects(assertVisualScenario(page,scenario),/did not open dialog/);
 count=1;await assert.rejects(assertVisualScenario(page,scenario),/did not open dialog/);
 visible=true;await assertVisualScenario(page,scenario);
});

test('visual fonts retry temporary failure and share exact successful bytes across sessions',async()=>{
 const cache=visualFontCache({wait:async()=>{}});let calls=0,disposed=0;const received=[];
 const route=()=>({request:()=>({url:()=> 'https://fonts.googleapis.com/css2?family=Inter',method:()=> 'GET',resourceType:()=> 'stylesheet',headers:()=>({'user-agent':'Chromium','authorization':'secret','cookie':'private'})}),
 fetch:async options=>{calls++;assert.equal(options.maxRedirects,0);assert.deepEqual(options.headers,{'user-agent':'Chromium'});if(calls===1)throw Error('network failure');return {status:()=>200,headers:()=>({'content-type':'text/css','access-control-allow-origin':'*','set-cookie':'ignored'}),body:async()=>Buffer.from('@font-face{}'),dispose:async()=>{disposed++}}},
 fulfill:async value=>received.push(value),abort:async()=>{throw Error('unexpected abort')}});
 await cache(route());await cache(route());
 assert.equal(calls,2);assert.equal(disposed,1);assert.equal(received.length,2);assert.deepEqual(received[0],received[1]);assert.equal(received[0].body.toString(),'@font-face{}');assert.equal(received[0].headers['set-cookie'],undefined);
});
test('visual font cache never fulfills failed or invalid resource and refuses other origins',async()=>{
 const cache=visualFontCache({wait:async()=>{}});let calls=0,aborted=0;
 const route={request:()=>({url:()=> 'https://fonts.gstatic.com/s/test/font.woff2',method:()=> 'GET',resourceType:()=> 'font',headers:()=>({})}),fetch:async()=>{calls++;return {status:()=>200,headers:()=>({'content-type':'text/html'}),dispose:async()=>{}}},fulfill:async()=>assert.fail('must not fulfill'),abort:async()=>{aborted++}};
 await cache(route);assert.equal(calls,3);assert.equal(aborted,1);
 await assert.rejects(cache({...route,request:()=>({...route.request(),url:()=> 'https://example.com/font.woff2'})}),/font or stylesheet unavailable/);assert.equal(calls,3);
});
