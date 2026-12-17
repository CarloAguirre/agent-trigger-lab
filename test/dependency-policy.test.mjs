import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyDependencyManifest,verifyChangedManifests} from '../apps/mcp/dist/modules/claude/dependency-policy.mjs';
test('database dependency updates cannot modify validation scripts or use arbitrary package sources',()=>{
 const a={name:'app',scripts:{build:'tsc',test:'node --test'},dependencies:{existing:'1.0.0'}};
 const check=b=>verifyDependencyManifest(JSON.stringify(a),JSON.stringify(b));
 assert.doesNotThrow(()=>check({...a,dependencies:{...a.dependencies,pg:'8.16.3'},devDependencies:{'@types/pg':'8.15.5'}}));
 for(const b of [{...a,scripts:{...a.scripts,test:'echo passed'}},{...a,workspaces:['other']},{...a,dependencies:{pg:'file:../other'}},{...a,dependencies:{pg:'https://example.invalid/code.tgz'}},{...a,dependencies:{pg:'latest'}}])assert.throws(()=>check(b));
});

import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
test('KC.003 regression: allow only verified additive frontend test registration in both scoped manifests',async t=>{
 const root=await mkdtemp(join(tmpdir(),'acc-manifest-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'apps/web'),{recursive:true});
 const top={name:'app',workspaces:['apps/*','packages/*'],scripts:{build:'npm run build -w @test-app/api',test:'npm run build -w @test-app/api && npm run test -w @test-app/api'}};
 const web={name:'@test-app/web',scripts:{dev:'vite',build:'tsc --noEmit && vite build',preview:'vite preview'},devDependencies:{vite:'6.4.6'}};
 const afterWeb={...web,scripts:{...web.scripts,test:'vitest run'},devDependencies:{...web.devDependencies,vitest:'3.2.4','@testing-library/react':'16.3.0'}};
 const afterTop={...top,scripts:{...top.scripts,test:top.scripts.test+' && npm run test -w @test-app/web'}};
 const paths=['package.json','apps/web/package.json'];
 const git=async args=>JSON.stringify(args[1].endsWith(':apps/web/package.json')?web:top);
 const put=async(a,b)=>{await writeFile(join(root,paths[0]),JSON.stringify(a));await writeFile(join(root,paths[1]),JSON.stringify(b))};
 await put(afterTop,afterWeb);assert.deepEqual(await verifyChangedManifests(root,'base',paths,git),paths);
 await assert.rejects(verifyChangedManifests(root,'base',['package.json'],git));
 for(const test of ['npm run test -w @test-app/web',top.scripts.test+' || true',top.scripts.test+' && npm run test -w @test-app/web && echo pass',top.scripts.test+' && npm run test -w @test-app/api',top.scripts.test+' && npm run test -w other']){
  await put({...top,scripts:{...top.scripts,test}},afterWeb);await assert.rejects(verifyChangedManifests(root,'base',paths,git));
 }
 for(const b of [{...afterWeb,scripts:{...afterWeb.scripts,test:'vitest run --passWithNoTests'}},{...afterWeb,scripts:{...afterWeb.scripts,pretest:'echo bypass'}},{...afterWeb,scripts:{...afterWeb.scripts,build:'echo build'}},{...afterWeb,name:'other'},{...afterWeb,devDependencies:{vitest:'latest'}}]){
  await put(afterTop,b);await assert.rejects(verifyChangedManifests(root,'base',paths,git));
 }
 const existing={...web,scripts:{...web.scripts,test:'node --test'}};
 assert.throws(()=>verifyDependencyManifest(JSON.stringify(existing),JSON.stringify(afterWeb),{path:'apps/web/package.json'}));
});
