import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const prior=path=>JSON.parse(execFileSync('git',['show','HEAD:'+path],{encoding:'utf8',maxBuffer:8*1024*1024}));
const desired={'@types/react':'19.2.7','@types/react-dom':'19.2.3'};
for(const path of ['package.json','apps/api/package.json','apps/web/package.json','apps/mcp/package.json','packages/contracts/package.json']){
 const expected=prior(path);
 if(path==='apps/web/package.json')Object.assign(expected.devDependencies,desired);
 assert.deepEqual(read(path),expected,'Unexpected manifest mutation: '+path);
}
const before=prior('package-lock.json'),after=read('package-lock.json');
assert.equal(after.lockfileVersion,3);
const old=before.packages,next=after.packages;
const expected=structuredClone(old['apps/web']);
Object.assign(expected.devDependencies,desired);
assert.deepEqual(next['apps/web'],expected);
for(const [path,entry] of Object.entries(old)){
 if(path==='apps/web')continue;
 assert.deepEqual(next[path],entry,'Unexpected existing lock entry mutation: '+path);
}
const added=Object.keys(next).filter(path=>!Object.hasOwn(old,path));
const names=new Set();
for(const path of added){
 const match=/(?:^|\/)node_modules\/(@types\/react-dom|@types\/react|csstype)$/.exec(path);
 assert.ok(match,'Unexpected added dependency: '+path);
 const name=match[1],entry=next[path];
 names.add(name);
 assert.equal(entry.dev,true,'Must be development-only: '+path);
 if(Object.hasOwn(desired,name))assert.equal(entry.version,desired[name]);
 assert.ok(entry.integrity,'Missing integrity: '+path);
 const url=new URL(entry.resolved);
 assert.ok(url.protocol==='https:'&&url.hostname==='registry.npmjs.org'&&!url.username&&!url.password&&!url.search&&!url.hash,'Unexpected registry: '+path);
}
assert.deepEqual([...names].sort(),['@types/react','@types/react-dom','csstype']);
mkdirSync('reports',{recursive:true});
writeFileSync('reports/react-types-diff.json',JSON.stringify({base:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),before:Object.keys(old).length,after:Object.keys(next).length,added:added.map(path=>({path,version:next[path].version,dev:next[path].dev})),removed:[],changedExisting:[]},null,2)+'\n');
console.log('React candidate: only '+added.length+' development type entries added; existing dependency entries unchanged.');
