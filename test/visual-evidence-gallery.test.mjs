import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readVisualEvidenceImage} from '../apps/api/dist/modules/orchestration/services/visual-evidence.service.js';
import {visualViewports} from '@agent/contracts';
const projectId='12345678-1234-1234-1234-123456789abc',artifact='22345678-1234-1234-1234-123456789abc';
const other='32345678-1234-1234-1234-123456789abc';
function pngHeader(width=1440,height=900,marker=0){
 const b=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.writeUInt32BE(13,8);b.write('IHDR',12);b.writeUInt32BE(width,16);b.writeUInt32BE(height,20);b[32]=marker;return b;
}
function runner(){
 const results=visualViewports.map(v=>({scenario:'initial',...v,totalPixels:v.width*v.height,differentPixels:v.width===1440?2:0,effectivePixels:v.width===1440?1:0}));
 const visual={schema:3,artifactId:artifact,results,rechecks:[{scenario:'initial',width:1440,referencePixels:0,actualPixels:0,differentPixels:4,effectivePixels:2}]};
 return {schema:2,projectId,history:[{conclusion:'success',claudeLocal:{projectId,visual}}]};
}
test('gallery serves only verified project evidence and chooses the same worst observation for each image',async t=>{
 const root=await mkdtemp(join(tmpdir(),'acc-gallery-'));t.after(()=>rm(root,{recursive:true,force:true}));const dir=join(root,artifact);await mkdir(dir);
 for(const kind of ['reference','actual','diff']){await writeFile(join(dir,'initial-1440x900-'+kind+'.png'),pngHeader(1440,900,1));await writeFile(join(dir,'initial-1440x900-'+kind+'-repeat.png'),pngHeader(1440,900,2))}
 const state=runner(),read=(kind='diff',p=projectId,a=artifact,s='initial',w='1440',r=state)=>readVisualEvidenceImage(r,p,a,s,w,kind,root);
 for(const kind of ['reference','actual','diff'])assert.equal((await read(kind)).png,pngHeader(1440,900,2).toString('base64'));
 assert.equal(await read('diff',other),null);assert.equal(await read('diff',projectId,other),null);
 assert.equal(await read('diff',projectId,artifact,'../initial'),null);assert.equal(await read('../diff'),null);assert.equal(await read('diff',projectId,artifact,'unknown'),null);
 assert.equal(await read('diff',projectId,artifact,'initial','390'),null);
 const bad=runner();bad.history[0].conclusion='failure';assert.equal(await read('diff',projectId,artifact,'initial','1440',bad),null);
 const foreign=runner();foreign.history[0].claudeLocal.projectId=other;assert.equal(await read('diff',projectId,artifact,'initial','1440',foreign),null);
 const file=join(dir,'initial-1440x900-diff-repeat.png');await writeFile(file,pngHeader(390,844));assert.equal(await read(),null);
 await rm(file);await symlink(join(dir,'initial-1440x900-diff.png'),file);assert.equal(await read(),null);
});
