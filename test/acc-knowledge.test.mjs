import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {knowledgeRules,knowledgeContext,exactLogoFailure,repairKnownVisualFailure} from '../apps/mcp/dist/modules/claude/knowledge.mjs';
const original='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aT+kAAAAASUVORK5CYII=';
const altered=original.replace('mP8/x8','mP9/x8');
const error='✖ the SVG symbols and the logo are those of the mockup\nAssertionError [ERR_ASSERTION]: el logo difiere de la maqueta\nℹ fail 1\n';
const source='apps/web/src/logo.ts',other='apps/web/src/other.ts',testFile='apps/api/test/web-ui.test.mjs';
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'acc-knowledge-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'apps/web/src'),{recursive:true});
 await mkdir(join(root,'apps/api/test'),{recursive:true});
 await writeFile(join(root,source),'export const logo="'+altered+'";');
 await writeFile(join(root,testFile),'// test unchanged');
 const logs=[];let auth=0;
 const input={root,allowed:[source,testFile],changed:[source,testFile],reference:'<img src="'+original+'">',failure:error,authorize:async()=>{auth++},inspect:async()=>[source,testFile],emit:m=>logs.push(m)};
 return {root,input,logs,authorized:()=>auth};
}
test('known visual rule is versioned and applicable only to prototype frontend or planning',()=>{
 assert.equal(knowledgeRules[0].id,'ACC-VIS-001');assert.equal(knowledgeRules[0].version,1);
 assert.match(knowledgeContext(true,true,[]),/ACC-VIS-001/);
 assert.match(knowledgeContext(true,false,[source]),/ACC-VIS-001/);
 assert.equal(knowledgeContext(false,false,[source]),'');
 assert.equal(knowledgeContext(true,false,[testFile]),'');
 assert.equal(exactLogoFailure(error),true);
 assert.equal(exactLogoFailure(error.replace('fail 1','fail 2')),false);
 assert.equal(exactLogoFailure('generic logo failure'),false);
});
test('exact known failure restores original bytes only in authorized changed frontend, not test',async t=>{
 const {root,input,logs,authorized}=await fixture(t);
 assert.equal(await repairKnownVisualFailure(input),true);
 assert.equal(authorized(),1);
 assert.equal(await readFile(join(root,source),'utf8'),'export const logo="'+original+'";');
 assert.equal(await readFile(join(root,testFile),'utf8'),'// test unchanged');
 assert.match(logs[0],/ACC-VIS-001.*pendiente de validación/);
 assert.equal(await repairKnownVisualFailure(input),false);
});
test('rule declines ambiguous assets, missing scope, unchanged candidates and unrelated errors',async t=>{
 const {root,input,authorized}=await fixture(t);
 await writeFile(join(root,other),'export const other="'+altered+'";');
 assert.equal(await repairKnownVisualFailure({...input,allowed:[source,other,testFile]}),false);
 assert.equal(await repairKnownVisualFailure({...input,allowed:[testFile]}),false);
 assert.equal(await repairKnownVisualFailure({...input,changed:[testFile]}),false);
 assert.equal(await repairKnownVisualFailure({...input,reference:input.reference+input.reference}),false);
 assert.equal(await repairKnownVisualFailure({...input,failure:error.replace('fail 1','fail 2')}),false);
 assert.equal(authorized(),0);
 assert.equal(await readFile(join(root,source),'utf8'),'export const logo="'+altered+'";');
});
test('rule cannot bypass revoked authorization',async t=>{
 const {root,input}=await fixture(t);
 await assert.rejects(repairKnownVisualFailure({...input,authorize:async()=>{throw Error('revoked')}}),/revoked/);
 assert.equal(await readFile(join(root,source),'utf8'),'export const logo="'+altered+'";');
});
