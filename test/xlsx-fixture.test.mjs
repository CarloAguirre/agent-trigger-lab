import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {xlsxFixture} from '../fixtures/xlsx-workbook.mjs';
test('XLSX fixture preserves shared strings, escaped text, numeric zero, sparse rows and columns beyond Z',async()=>{
 const zip=await JSZip.loadAsync(await xlsxFixture({'EDT & demo':[['<&"\' >',0,12.5],[],Array.from({length:27},(_,i)=>i===26?'end':null)]}));
 const xml=path=>zip.file(path).async('string');
 assert.match(await xml('xl/workbook.xml'),/name="EDT &amp; demo"/);
 assert.match(await xml('xl/sharedStrings.xml'),/&lt;&amp;&quot;&apos; &gt;/);
 const sheet=await xml('xl/worksheets/sheet1.xml');
 assert.match(sheet,/<c r="A1" t="s"><v>0<\/v><\/c>/);
 assert.match(sheet,/<c r="B1"><v>0<\/v><\/c>/);
 assert.match(sheet,/<c r="C1"><v>12\.5<\/v><\/c>/);
 assert.match(sheet,/<c r="AA3" t="s"><v>1<\/v><\/c>/);
 assert.doesNotMatch(sheet,/<row r="2"/);
 assert.ok(zip.file('[Content_Types].xml'));assert.ok(zip.file('_rels/.rels'));
});
