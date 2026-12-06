import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const web=fileURLToPath(new URL('../apps/web/',import.meta.url));
const requireWeb=createRequire(new URL('../apps/web/package.json',import.meta.url));
test('Shared visual components have a single TSX implementation and migrated consumers',()=>{
 const source=readFileSync(join(web,'src','shared','components','Modal.tsx'),'utf8');
 assert.match(source,/useRef<HTMLDialogElement>\(null\)/);
 assert.match(source,/const dialog=ref.current/);
 assert.match(source,/if\(!closeDisabled\)onClose\(\)/);
 assert.match(readFileSync(join(web,'src','components.jsx'),'utf8'),/export \* from '\.\/components\.tsx'/);
 for(const name of readdirSync(join(web,'src')).filter(n=>/\.[jt]sx$/.test(n)&&n!=='components.jsx')){
  assert.doesNotMatch(readFileSync(join(web,'src',name),'utf8'),/from ['"]\.\/components\.jsx['"]/,name);
 }
});
test('Shared TSX components render existing markup, defaults and nullish values',()=>{
 const {buildSync}=requireWeb('esbuild');
 const dir=mkdtempSync(join(tmpdir(),'acc-web-components-'));
 try{
  const result=buildSync({stdin:{contents:`
   import React from 'react';
   import {renderToStaticMarkup} from 'react-dom/server';
   import {Icon,Panel,Metric,Empty,Heading,Badge,Modal,Field,KV} from './src/components';
   export const html=renderToStaticMarkup(<><Panel title="Panel" extra={<Badge tone="good">OK</Badge>}><Metric label="HH" value={0} caption="Base"/><Icon name="folder"/><Empty title="Empty"/><Heading title="Heading" subtitle="Sub"/><Modal title="Details" onClose={()=>{}} closeDisabled={true}><Field label="Name"><input/></Field><KV rows={ [['Zero',0],['Missing',null],['Empty string','']]}/></Modal></Panel></>);
  `,resolveDir:web,loader:'tsx'},bundle:true,platform:'node',format:'cjs',write:false,define:{'process.env.NODE_ENV':'"production"'}});
  const path=join(dir,'fixture.cjs');writeFileSync(path,result.outputFiles[0].contents);
  const {html}=createRequire(path)(path);
  for(const expected of ['class="panel"','class="panel-head"','class="badge good"','<strong>0</strong>','width="18"','height="18"','aria-hidden="true"','class="empty"','class="page-head"','aria-label="Details"','WORKSPACE LOCAL','disabled=""','aria-label="Cerrar"','class="field"','<dt>Zero</dt><dd>0</dd>','<dt>Missing</dt><dd>—</dd>','<dt>Empty string</dt><dd></dd>'])assert.ok(html.includes(expected),expected+' absent from '+html);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
