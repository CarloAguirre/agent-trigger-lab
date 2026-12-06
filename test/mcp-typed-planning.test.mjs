import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlanningBridge as historical} from '../apps/mcp/src/planning-bridge.mjs';
import {createPlanningBridge} from '../apps/mcp/dist/modules/planning/planning-bridge.mjs';
import {matchesTicket,digest,exact} from '../apps/mcp/dist/shared/security/tickets.mjs';
test('MCP compiles strict TypeScript and historical planning entrypoint forwards to one implementation',()=>{
 assert.equal(historical,createPlanningBridge);
 const read=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
 const config=read('apps/mcp/tsconfig.json'),pkg=read('apps/mcp/package.json'),lock=read('package-lock.json');
 assert.equal(config.compilerOptions.strict,true);
 assert.equal(config.compilerOptions.noEmitOnError,true);
 assert.deepEqual(pkg.devDependencies,lock.packages['apps/mcp'].devDependencies);
 for(const [name,version] of Object.entries(pkg.devDependencies))assert.equal(lock.packages['node_modules/'+name].version,version);
 const bridge=createPlanningBridge();
 for(const value of [null,[],{},'bad',{action:'start',context:null}])assert.throws(()=>bridge.admin(value));
 assert.throws(()=>bridge.claim('a'.repeat(64)));
 assert.throws(()=>bridge.submit('a'.repeat(64),{}));
});
test('Ticket validation is exact and rejects malformed or missing keys',()=>{
 const ticket='a'.repeat(64),key=digest(ticket);
 assert.equal(matchesTicket(ticket,key),true);
 for(const value of [null,{},'A'.repeat(64),'a'.repeat(63),'b'.repeat(64)])assert.equal(matchesTicket(value,key),false);
 assert.equal(matchesTicket(ticket,undefined),false);
 assert.equal(exact({action:'start',context:{}},['action','context']),true);
 assert.equal(exact({action:'start',context:{},extra:1},['action','context']),false);
 assert.equal(exact([],[]),false);
});
