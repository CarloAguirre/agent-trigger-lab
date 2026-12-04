import test from 'node:test';
import assert from 'node:assert/strict';
import {totalAfterDiscount} from './discount.mjs';

const cases=[
  ['standard',10000,20,8000],
  ['zero-discount',10000,0,10000],
  ['full-discount',10000,100,0],
  ['rounding',999,15,849],
  ['zero-subtotal',0,25,0]
];
for(const [name,subtotal,percent,expected] of cases){
  test('V6 '+name,()=>{
    const actual=totalAfterDiscount(subtotal,percent);
    console.log('LAB-V6 '+JSON.stringify({name,subtotal,percent,expected,actual}));
    assert.equal(actual,expected);
  });
}
test('V6 invalid inputs rejected',()=>{
  for(const args of [[-1,20],[100,-1],[100,101],[1.2,20],[100,2.5]])assert.throws(()=>totalAfterDiscount(...args),RangeError);
});
