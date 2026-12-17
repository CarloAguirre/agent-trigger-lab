import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePixelPayload} from '../scripts/visual-pixels.mjs';
import {visualEdgePolicy,visualSummary,validVisualEvidence,visualViewports,observeKnowledge} from '@agent/contracts';
const width=200,height=200;
function fixture(){
 const a=new Uint8ClampedArray(width*height*4);
 for(let i=0;i<a.length;i+=4){const v=(i/4)%width<100?30:160;a.set([v,v,v,255],i)}
 return a;
}
const at=(x,y)=>(y*width+x)*4;
const compare=(a,b)=>comparePixelPayload({a,b,width,height,policy:visualEdgePolicy});
test('one RGB unit at a matched opaque edge is counted exactly and only forgiven effectively',async()=>{
 const a=fixture(),b=a.slice();b[at(99,90)]++;b[at(100,90)]--;
 assert.deepEqual(await compare(a,b),{differentPixels:2,effectivePixels:0});
 assert.deepEqual(await compare(b,a),{differentPixels:2,effectivePixels:0});
});
test('flat color, alpha, two-unit change and shifted edge remain penalized',async()=>{
 const a=fixture(),b=a.slice();b[at(10,10)]++;b[at(99,20)+3]--;b[at(99,30)]+=2;
 assert.deepEqual(await compare(a,b),{differentPixels:3,effectivePixels:3});
 const shifted=a.slice();for(let y=0;y<height;y++)shifted.set([160,160,160,255],at(99,y));
 assert.deepEqual(await compare(a,shifted),{differentPixels:200,effectivePixels:200});
 const tint=a.slice();for(let i=0;i<tint.length;i+=4)tint[i]++;
 assert.deepEqual(await compare(a,tint),{differentPixels:40000,effectivePixels:40000});
});
test('the cap is all-or-nothing, not the most favorable subset of pixels',async()=>{
 const a=fixture(),b=a.slice();for(let y=10;y<15;y++)b[at(99,y)]++;
 assert.deepEqual(await compare(a,b),{differentPixels:5,effectivePixels:5});
});
function proof(){
 const results=visualViewports.flatMap(v=>['initial','arithmetic','iva','discount','division-error','shortcuts'].map(scenario=>({scenario,...v,differentPixels:0,effectivePixels:0,totalPixels:v.width*v.height})));
 for(const r of results){if(r.scenario==='iva'){r.differentPixels=({1440:82,768:51,390:15})[r.width];r.effectivePixels=({1440:2,768:1,390:0})[r.width]}}
 return {schema:3,artifactId:'12345678-1234-1234-1234-123456789abc',results,rechecks:results.filter(r=>r.differentPixels).map(r=>({scenario:r.scenario,width:r.width,referencePixels:0,actualPixels:0,differentPixels:r.differentPixels,effectivePixels:r.effectivePixels}))};
}
test('schema 3 preserves raw metric, requires exact nonzero recaptures and takes worst effective result',()=>{
 const p=proof();assert.ok(validVisualEvidence(p));assert.equal(visualSummary(p).exactDifferentPixels,148);assert.equal(visualSummary(p).differentPixels,3);
 assert.equal(validVisualEvidence({...p,rechecks:[]}),false);
 const changed=structuredClone(p);changed.rechecks[0].effectivePixels=27;assert.equal(validVisualEvidence(changed),false);assert.equal(visualSummary(changed).differentPixels,28);
 const unstable=structuredClone(p);unstable.rechecks[0].referencePixels=26;assert.equal(validVisualEvidence(unstable),false);
 for(const n of [-1,83,1.5]){const q=structuredClone(p);q.results.find(r=>r.differentPixels===82).effectivePixels=n;assert.equal(validVisualEvidence(q,false),false)}
 const q=structuredClone(p);q.results.find(r=>r.differentPixels===82).differentPixels=200;assert.equal(validVisualEvidence(q,false),false);
 const legacy={...p,schema:2,results:p.results.map(({effectivePixels,...r})=>r),rechecks:p.rechecks.map(({effectivePixels,...r})=>r)};
 assert.equal(validVisualEvidence(legacy,false),true);assert.equal(validVisualEvidence(legacy),false);
 assert.equal(observeKnowledge('[ACC] ACC-VIS-006 · PASS · 148 px exactos · 3 px efectivos').ruleId,'ACC-VIS-006');
});
