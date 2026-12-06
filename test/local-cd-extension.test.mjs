import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import JSZip from 'jszip';
test('VSIX contains local-only extension, manifest and executable without external dependencies',async()=>{
 const p=JSON.parse(await readFile('extensions/acc-connector/package.json','utf8'));
 assert.deepEqual(p.extensionKind,['ui']);assert.equal(p.capabilities.untrustedWorkspaces.supported,false);
 assert.equal(p.dependencies,undefined);
 const dir=await mkdtemp(join(tmpdir(),'acc-vsix-')),output=join(dir,'connector.vsix');
 try{
  execFileSync(process.execPath,['scripts/package-connector.mjs',output],{encoding:'utf8'});
  const zip=await JSZip.loadAsync(await readFile(output));
  for(const file of ['[Content_Types].xml','extension.vsixmanifest','extension/package.json','extension/extension.cjs','extension/runner.cjs','extension/README.md'])assert.ok(zip.file(file),file);
  assert.equal(JSON.parse(await zip.file('extension/package.json').async('string')).main,'./extension.cjs');
 }finally{await rm(dir,{recursive:true,force:true})}
});
