import test from 'node:test';
import assert from 'node:assert/strict';
import {shippingCents} from './src/shipping.mjs';
import {taxCents} from './src/tax.mjs';
for(const [name,fn,input,expected] of [
 ['shipping-below',shippingCents,4999,499],
 ['shipping-threshold',shippingCents,5000,0],
 ['shipping-above',shippingCents,9000,0],
 ['tax-standard',taxCents,10000,1900],
 ['tax-rounding',taxCents,199,38],
 ['tax-zero',taxCents,0,0]
]){
 test('V62 '+name,()=>{
  const actual=fn(input);
  console.log('LAB-V62 '+JSON.stringify({name,input,expected,actual}));
  assert.equal(actual,expected);
 });
}
