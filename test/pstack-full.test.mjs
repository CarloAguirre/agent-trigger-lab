import test from 'node:test';
import assert from 'node:assert/strict';
import {createPstackTools,pstackTools,pstackInstruction} from '../apps/mcp/dist/modules/methodology/pstack.mjs';
import {pstackSource,pstackDocuments,bundledPstack} from '../apps/mcp/dist/modules/methodology/pstack-snapshot.mjs';
test('Pinned full Pstack catalog includes principles, skills, playbooks and references; no commands or URLs accepted',async()=>{
 const api=createPstackTools(async()=>{throw Error('No network expected')});
 const c=(await api.call('get_pstack_catalog_v83',{})).result;
 assert.equal(c.structuredContent.source.commit,'d478a0dd244b72c5bbac8c98b132c373a3502375');
 assert.ok(c.structuredContent.documents.length>=115);assert.deepEqual(JSON.parse(c.content[0].text).documents,c.structuredContent.documents);
 for(const path of ['skills/tdd/SKILL.md','skills/poteto-mode/playbooks/shipping.md','skills/architect/SKILL.md','skills/create-verification-skill/SKILL.md'])assert.ok(c.structuredContent.documents.some(x=>x.path===path));
 assert.match(pstackInstruction,/La metodología no concede permisos/);
 for(const path of ['../../.env','https://example.com/x','skills/unknown/SKILL.md'])assert.equal((await api.call('get_pstack_document_v83',{path})).result.isError,true);
 assert.equal((await api.call('get_pstack_catalog_v83',{url:'https://example.com'})).result.isError,true);
 assert.ok(pstackTools.every(t=>t.annotations.readOnlyHint));
});
test('Bundled Pstack documents match exact pinned Git blobs and retain source text',async()=>{
 const api=createPstackTools(async()=>{throw Error('No network expected')});
 for(const [path,expected] of Object.entries(bundledPstack)){
  const reply=(await api.call('get_pstack_document_v83',{path})).result;
  assert.equal(reply.isError,undefined,path);assert.equal(reply.content[0].text,expected,path);assert.equal(reply.structuredContent.text,expected,path);
 }
 const tdd=await api.read('skills/tdd/SKILL.md');assert.match(tdd,/Run the new test before fixing/);
 const prove=await api.read('skills/principle-prove-it-works/SKILL.md');assert.match(prove,/end-to-end/);
});
test('Unbundled catalog content fails closed on tampering and does not follow redirects',async()=>{
 const entry=pstackDocuments.find(d=>!Object.hasOwn(bundledPstack,d.path));
 const api=createPstackTools(async(url,options)=>{assert.equal(url,'https://raw.githubusercontent.com/'+pstackSource.repository+'/'+pstackSource.commit+'/'+entry.path.split('/').map(encodeURIComponent).join('/'));assert.equal(options.redirect,'error');return new Response('tampered')});
 assert.equal((await api.call('get_pstack_document_v83',{path:entry.path})).result.isError,true);
});

test('Core methodology reaches Claude even when the MCP client displays only metadata',async()=>{const api=createPstackTools(async()=>{throw Error('No network expected')});const c=await api.coreContext();assert.match(c,/skills\/tdd\/SKILL.md/);assert.match(c,/Run the new test before fixing/);assert.match(c,/end-to-end/);assert.match(c,/skills\/poteto-mode\/playbooks\/feature.md/)});
