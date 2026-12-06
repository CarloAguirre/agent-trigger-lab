// Experimental branch only: report changes without writing to the repository index.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const read=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
const prior=path=>JSON.parse(execFileSync('git',['show','HEAD:'+path],{encoding:'utf8',maxBuffer:8*1024*1024}));
const paths=['package.json','apps/api/package.json','apps/mcp/package.json','apps/web/package.json','packages/contracts/package.json'];
for(const path of paths){
 const expected=prior(path);
 if(path==='apps/api/package.json')expected.dependencies.typeorm='1.1.4';
 assert.deepEqual(read(path),expected,'Unexpected manifest changes: '+path);
}
const before=prior('package-lock.json'),after=read('package-lock.json');
assert.equal(after.lockfileVersion,3);
assert.equal(after.packages['apps/api'].dependencies.typeorm,'1.1.4');
const entries=Object.entries(after.packages).filter(([path])=>/(^|\/)node_modules\/typeorm$/.test(path));
assert.ok(entries.length===1&&entries[0][1].version==='1.1.4','Exactly one resolved TypeORM 1.1.4 required');
const old=before.packages,next=after.packages;
const added=Object.keys(next).filter(p=>!Object.hasOwn(old,p)).map(p=>({path:p,version:next[p].version}));
const removed=Object.keys(old).filter(p=>!Object.hasOwn(next,p)).map(p=>({path:p,version:old[p].version}));
const changed=Object.keys(next).filter(p=>Object.hasOwn(old,p)&&old[p].version!==next[p].version).map(p=>({path:p,from:old[p].version,to:next[p].version}));
for(const [path,p] of Object.entries(next)){
 if(!path.includes('node_modules/')||p.link)continue;
 assert.ok(p.integrity,'Missing integrity: '+path);
 const url=new URL(p.resolved);
 assert.ok(url.protocol==='https:'&&url.hostname==='registry.npmjs.org'&&!url.username&&!url.password&&!url.search&&!url.hash,'Unexpected registry: '+path);
}
mkdirSync('reports',{recursive:true});
writeFileSync('reports/dependency-diff.json',JSON.stringify({base:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),before:Object.keys(old).length,after:Object.keys(next).length,added,removed,changed},null,2)+'\n');
console.log('Candidate resolved: TypeORM 1.1.4; '+added.length+' added, '+removed.length+' removed, '+changed.length+' version changes. Review reports/dependency-diff.json.');
