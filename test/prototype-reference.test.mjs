import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import JSZip from 'jszip';
import {validPaths,prototypeReferencePath,withinUnifiedScope,prototypeSourceAuthority} from '@agent/contracts';
import {prototypeFiles,prototypeContext,wordText} from '../apps/mcp/dist/modules/claude/prototype.mjs';
import {deriveUnifiedScope,validateUnifiedScope} from '../apps/api/dist/modules/orchestration/domain/unified-launch-policy.js';
import {hash,methodology} from '@agent/contracts/planning';
const line=(p,mode='100644')=>mode+' blob '+'a'.repeat(40)+'\t'+p+'\0';
test('prototype is visible as reference but excluded from every write envelope',()=>{
 const paths=['apps/api/src/app.ts','prototipo/design/maqueta.html','prototipo/k-Calc · Maqueta v1.html','prototipo/design/tokens.json'];
 const snapshot={schema:2,projectId:'12345678-1234-1234-1234-123456789abc',projectName:'demo',edtSha:'a'.repeat(64),repository:{name:'Example/sandbox',branch:'main',sha:'b'.repeat(40),workflow:{id:5,name:'CI',path:'.github/workflows/ci.yml'},paths},methodology,activities:[{id:'a',scope:'DEVELOPMENT'}],assumptions:[],stages:[]};
 const scope=deriveUnifiedScope({...snapshot,contextHash:hash(snapshot)});
 assert.deepEqual(scope.directories,['apps/api/src']);assert.deepEqual(scope.files,[]);
 for(const p of paths.slice(1)){assert.ok(prototypeReferencePath(p));assert.equal(validPaths([p]),false);assert.equal(withinUnifiedScope({files:[p],directories:['prototipo'],maxAgentActivities:1},p),false)}
 assert.equal(validPaths(['PROTOTIPO/design/a.html']),false);
 assert.throws(()=>validateUnifiedScope({files:[],directories:['prototipo'],maxAgentActivities:1}));
 for(const p of ['prototipo/../a.pdf','prototipo/.env','prototipo/secrets/a.json','other/maqueta.html'])assert.equal(prototypeReferencePath(p),false);
 assert.deepEqual(prototypeFiles(line(paths[1])+line(paths[2])+line('prototipo/link.pdf','120000')),paths.slice(1,3));
});
test('tracked DOCX text supplied as bounded read-only data; no prototype remains compatible',async()=>{
 const root=await mkdtemp(join(tmpdir(),'acc-prototype-test-'));
 try{
  await mkdir(join(root,'prototipo','design'),{recursive:true});
  const doc='prototipo/design/casos de uso.docx',html='prototipo/design/maqueta.html';
  const zip=new JSZip();zip.file('word/document.xml','<w:document><w:p><w:r><w:t>IVA 19% &amp; total</w:t></w:r></w:p></w:document>');
  await writeFile(join(root,doc),await zip.generateAsync({type:'nodebuffer'}));await writeFile(join(root,html),'<script>never execute</script>');
  const context=await prototypeContext(root,line(doc)+line(html));
  assert.ok(context.includes(prototypeSourceAuthority));assert.match(context,/IVA 19% & total/);assert.ok(context.includes(html));assert.ok(!context.includes('never execute'));
  assert.equal(await prototypeContext(root,''),'');assert.equal(wordText('<w:p><w:t>A</w:t><w:t>B</w:t></w:p>'),'AB');
 }finally{await rm(root,{recursive:true,force:true})}
});
