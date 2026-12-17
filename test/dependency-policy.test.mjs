import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyDependencyManifest} from '../apps/mcp/dist/modules/claude/dependency-policy.mjs';
test('database dependency updates cannot modify validation scripts or use arbitrary package sources',()=>{
 const a={name:'app',scripts:{build:'tsc',test:'node --test'},dependencies:{existing:'1.0.0'}};
 const check=b=>verifyDependencyManifest(JSON.stringify(a),JSON.stringify(b));
 assert.doesNotThrow(()=>check({...a,dependencies:{...a.dependencies,pg:'8.16.3'},devDependencies:{'@types/pg':'8.15.5'}}));
 for(const b of [{...a,scripts:{...a.scripts,test:'echo passed'}},{...a,workspaces:['other']},{...a,dependencies:{pg:'file:../other'}},{...a,dependencies:{pg:'https://example.invalid/code.tgz'}},{...a,dependencies:{pg:'latest'}}])assert.throws(()=>check(b));
});
