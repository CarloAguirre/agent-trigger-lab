import test from 'node:test';
import assert from 'node:assert/strict';
import {WEB_COMPATIBILITY_KEY,readClientFeatures,chatLaunchHelp} from '../apps/web/src/feature-flags.mjs';
test('classic Web is hidden by default, explicit local flag enables compatibility',()=>{
 assert.deepEqual(readClientFeatures(),{chatgptWeb:false});
 assert.deepEqual(readClientFeatures({getItem(){throw Error('unavailable')}}),{chatgptWeb:false});
 for(const value of [null,'false','1','TRUE'])assert.equal(readClientFeatures({getItem:()=>value}).chatgptWeb,false);
 assert.equal(readClientFeatures({getItem(key){assert.equal(key,WEB_COMPATIBILITY_KEY);return 'true'}}).chatgptWeb,true);
});
test('desktop launch helper keeps generic and legacy paths distinct',()=>{
 assert.deepEqual(chatLaunchHelp(),{tool:'open_project_conversation_panel_v72',desktop:true,webFallback:false});
 assert.equal(chatLaunchHelp({web:true}).webFallback,true);
 assert.deepEqual(chatLaunchHelp({generic:false,web:true}),{tool:'open_taskflow_runner_v6102',desktop:false,webFallback:false});
});
