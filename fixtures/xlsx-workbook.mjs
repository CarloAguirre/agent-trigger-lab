// Test-only OOXML fixture builder. Does not use the production reader.
import JSZip from 'jszip';

const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const ct='http://schemas.openxmlformats.org/package/2006/content-types';
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const xml=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
function column(index){
 let result='';
 for(let n=index+1;n>0;n=Math.floor((n-1)/26))result=String.fromCharCode(65+(n-1)%26)+result;
 return result;
}
export async function xlsxFixture(sheets){
 const zip=new JSZip(),names=Object.keys(sheets),strings=[],indices=new Map();
 let stringCount=0;
 function shared(value){
  stringCount++;
  if(!indices.has(value)){indices.set(value,strings.length);strings.push(value);}
  return indices.get(value);
 }
 for(const [i,name] of names.entries()){
  const rows=sheets[name].map((row,j)=>{
   const cells=row.map((value,k)=>{
    if(value===null||value===undefined)return '';
    const ref=column(k)+(j+1);
    if(typeof value==='string')return '<c r="'+ref+'" t="s"><v>'+shared(value)+'</v></c>';
    if(typeof value==='number'&&Number.isFinite(value))return '<c r="'+ref+'"><v>'+value+'</v></c>';
    if(typeof value==='boolean')return '<c r="'+ref+'" t="b"><v>'+Number(value)+'</v></c>';
    throw new TypeError('Unsupported fixture cell at '+ref);
   }).join('');
   return cells?'<row r="'+(j+1)+'">'+cells+'</row>':'';
  }).join('');
  zip.file('xl/worksheets/sheet'+(i+1)+'.xml',declaration+'<worksheet xmlns="'+main+'"><sheetData>'+rows+'</sheetData></worksheet>');
 }
 zip.file('xl/sharedStrings.xml',declaration+'<sst xmlns="'+main+'" count="'+stringCount+'" uniqueCount="'+strings.length+'">'+strings.map(s=>'<si><t xml:space="preserve">'+xml(s)+'</t></si>').join('')+'</sst>');
 zip.file('xl/workbook.xml',declaration+'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+names.map((name,i)=>'<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>');
 zip.file('xl/_rels/workbook.xml.rels',declaration+'<Relationships xmlns="'+pkg+'">'+names.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="sharedStrings" Type="'+rel+'/sharedStrings" Target="sharedStrings.xml"/></Relationships>');
 zip.file('_rels/.rels',declaration+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 zip.file('[Content_Types].xml',declaration+'<Types xmlns="'+ct+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'+names.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>');
 return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
