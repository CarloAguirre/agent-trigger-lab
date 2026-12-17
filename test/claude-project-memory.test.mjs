import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedProjectMemory,memoryPrompt} from '../apps/mcp/dist/modules/claude/project-memory.mjs';
import {claudeArguments} from '../apps/mcp/dist/modules/claude/cli.mjs';
const base='a'.repeat(40),commit='b'.repeat(40),current='c'.repeat(40),blob='d'.repeat(40),newBlob='e'.repeat(40);
const tree=(rows)=>rows.map(([p,h])=>'100644 blob '+h+'\t'+p+'\0').join('');
test('project memory reuses only actual approved unchanged blobs in ancestor commits',async()=>{
 const h={activityId:'old',title:'Contracts',objective:'Define calculation contract',base,commit,paths:['src/a.ts','src/b.ts']};
 const git=async args=>{
  if(args[0]==='merge-base'){assert.equal(args[2],commit);assert.equal(args[3],current);return ''}
  if(args[0]==='show')return base;
  if(args[0]==='diff')return 'src/a.ts\0src/b.ts\0';
  if(args[0]==='--literal-pathspecs')return tree([['src/a.ts',blob],['src/b.ts',blob]]);
  throw Error('unexpected');
 };
 const input={history:[h,{...h,activityId:'current'},{...h,activityId:'bad',paths:['src/a.ts']}],base:current,activityId:'current',paths:['src/a.ts'],dependencies:['old']};
 const result=await verifiedProjectMemory(input,tree([['src/a.ts',blob],['src/b.ts',newBlob]]),git);
 assert.equal(result.length,1);assert.deepEqual(result[0].files,[{path:'src/a.ts',blob}]);assert.equal(result[0].partiallySuperseded,true);assert.match(memoryPrompt(result),/Define calculation contract/);assert.doesNotMatch(memoryPrompt(result),/src\/b\.ts/);
 assert.deepEqual(await verifiedProjectMemory(input,'',git),[]);
 assert.deepEqual(await verifiedProjectMemory(input,tree([['src/a.ts',blob]]),async()=>{throw Error('not ancestor')}),[]);
});
test('CLI does not impose an arbitrary number of model turns',()=>assert.ok(!claudeArguments(['src/a.ts'],false).includes('--max-turns')));
