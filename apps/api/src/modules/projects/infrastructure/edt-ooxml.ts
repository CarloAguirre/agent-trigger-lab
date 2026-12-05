import JSZip from 'jszip';
import {SaxesParser,type SaxesTagNS} from 'saxes';
import {posix} from 'node:path';
import {Readable} from 'node:stream';
import type {EdtSheets} from '../domain/project-snapshot.js';

type CellValue=string|number|null;
type Relationship={target:string|undefined;type:string|undefined;mode:string|undefined};
type Cell={ref:string;col:number;type:string|undefined;hasValue:boolean;formula:boolean;value:string;inline:string};
type Row={r:number;values:CellValue[]};
type XmlHandlers={open?:(node:SaxesTagNS,stack:SaxesTagNS[])=>void;text?:(value:string,stack:SaxesTagNS[])=>void;close?:(node:SaxesTagNS,stack:SaxesTagNS[])=>void};

const MAIN='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG='http://schemas.openxmlformats.org/package/2006/relationships';
const wanted=['EDT_Detalle','Tramos','Supuestos','Roadmap_Semanal'];
function fail(m:string):never{throw Error(m)}
const attr=(node:SaxesTagNS,name:string,uri='')=>Object.values(node.attributes).find(a=>a.local===name&&a.uri===uri)?.value;
const is=(node:SaxesTagNS|undefined,name:string,uri=MAIN)=>node?.local===name&&node?.uri===uri;

// Use namespace URIs, not literal prefixes; reject DTDs and never resolve external entities.
function xml(data:string,handlers:XmlHandlers){
 const stack:SaxesTagNS[]=[],parser=new SaxesParser({xmlns:true} as const);
 parser.on('error',e=>{throw e});
 parser.on('doctype',()=>fail('DTD no permitido en XLSX'));
 parser.on('opentag',node=>{
 if(stack.length>=64)fail('XML excede profundidad permitida');
 handlers.open?.(node,stack);stack.push(node);
 });
 const onText=(value:string)=>handlers.text?.(value,stack);
 parser.on('text',onText);parser.on('cdata',onText);
 parser.on('closetag',node=>{stack.pop();handlers.close?.(node,stack)});
 parser.write(data).close();
}
function relations(data:string){
 const map=new Map<string,Relationship>();
 xml(data,{open(n,s){
 if(!is(n,'Relationship',PKG)||!is(s.at(-1),'Relationships',PKG))return;
 const id=attr(n,'Id');if(!id||map.has(id))fail('Relación XLSX inválida o duplicada');
 map.set(id,{target:attr(n,'Target'),type:attr(n,'Type'),mode:attr(n,'TargetMode')});
 }});
 return map;
}
function partPath(rel:Relationship|undefined,type:string){
 if(!rel||rel.type!==REL+'/'+type||(rel.mode&&rel.mode!=='Internal')||typeof rel.target!=='string')fail('Relación interna XLSX inválida: '+type);
 const t=rel.target;
 if(!/^[A-Za-z0-9_./-]+$/.test(t)||t.split('/').includes('..'))fail('Ruta interna XLSX no admitida');
 const p=posix.normalize(t.startsWith('/')?t.slice(1):'xl/'+t);
 if(!p.startsWith('xl/')||!p.endsWith('.xml'))fail('Parte XLSX fuera de alcance');
 return p;
}
function workbook(data:string){
 const sheets=new Map<string,string>();
 xml(data,{open(n,s){
 if(!is(n,'sheet')||!is(s.at(-1),'sheets')||!is(s.at(-2),'workbook'))return;
 const name=attr(n,'name'),id=attr(n,'id',REL);
 if(!name||!id||sheets.has(name))fail('Hoja XLSX inválida o duplicada');
 sheets.set(name,id);
 }});
 if(!sheets.has('EDT_Detalle'))fail('Se requiere hoja EDT_Detalle');
 return sheets;
}
function sharedStrings(data:string){
 const values:(string|null)[]=[];let value:string|null=null;
 xml(data,{
 open(n,s){if(is(n,'si')&&is(s.at(-1),'sst')){value='';}},
 text(v,s){
 if(value===null||!is(s.at(-1),'t'))return;
 if(is(s.at(-2),'si')||(is(s.at(-2),'r')&&is(s.at(-3),'si'))){value+=v;if(value.length>32767)fail('Texto XLSX demasiado largo')}
 },
 close(n,s){if(is(n,'si')&&is(s.at(-1),'sst')){values.push(value);value=null;if(values.length>100000)fail('Demasiados textos compartidos')}}
 });
 return values;
}
function cellValue(c:Cell,strings:(string|null)[]):CellValue{
 if(c.formula&&!c.hasValue)fail('Fórmula sin resultado guardado: '+c.ref);
 if(c.type==='inlineStr'){if(c.formula)fail('Fórmula inline no admitida');return c.inline||null}
 if(!c.hasValue)return null;
 if(c.type==='s'){
 if(!/^\d+$/.test(c.value)||!Number.isSafeInteger(Number(c.value))||Number(c.value)>=strings.length)fail('Referencia a texto compartido inválida: '+c.ref);
 return strings[Number(c.value)];
 }
 if(c.type==='str')return c.value;
 if(c.type==='n'||c.type===undefined){
 if(!c.value.trim())return null;
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(c.value.trim()))fail('Número inválido: '+c.ref);
 const v=Number(c.value);if(!Number.isFinite(v))fail('Número inválido: '+c.ref);return v;
 }
 fail('Tipo de celda no soportado: '+c.ref+' ('+c.type+')');
}
function worksheet(data:string,strings:(string|null)[]):CellValue[][]{
 const rows:CellValue[][]=[];let row:Row|null=null,cell:Cell|null=null;
 xml(data,{
 open(n,s){
 if(is(n,'row')&&is(s.at(-1),'sheetData')&&is(s.at(-2),'worksheet')){
 const r=Number(attr(n,'r')||rows.length+1);
 if(!Number.isInteger(r)||r<1||r>5004||r<=rows.length)fail('Fila XLSX fuera de límites o desordenada');
 while(rows.length<r)rows.push([]);row={r,values:rows[r-1]};
 }else if(row&&is(n,'c')&&is(s.at(-1),'row')){
 const ref=attr(n,'r')??'',m=/^([A-Z]{1,3})([1-9]\d*)$/.exec(ref||'');
 if(!m||Number(m[2])!==row.r)fail('Referencia de celda XLSX inválida');
 let col=0;for(const a of m[1])col=col*26+a.charCodeAt(0)-64;
 if(col<1||col>64||col<=row.values.length)fail('Columna XLSX fuera de límites o desordenada');
 cell={ref,col,type:attr(n,'t'),hasValue:false,formula:false,value:'',inline:''};
 }else if(cell&&is(s.at(-1),'c')){
 if(is(n,'f'))cell.formula=true;
 if(is(n,'v'))cell.hasValue=true;
 }
 },
 text(v,s){
 if(!cell)return;
 if(is(s.at(-1),'v')&&is(s.at(-2),'c'))cell.value+=v;
 if(is(s.at(-1),'t')&&(is(s.at(-2),'is')||(is(s.at(-2),'r')&&is(s.at(-3),'is'))))cell.inline+=v;
 if(cell.value.length>32767||cell.inline.length>32767)fail('Celda excede límite: '+cell.ref);
 },
 close(n,s){
 if(cell&&is(n,'c')&&is(s.at(-1),'row')){
 if(!row)fail('Celda sin fila XLSX');
 while(row.values.length<cell.col-1)row.values.push(null);
 row.values.push(cellValue(cell,strings));cell=null;
 }
 if(row&&is(n,'row')&&is(s.at(-1),'sheetData'))row=null;
 }
 });
 return rows;
}
export async function readEDTSheets(buffer:Buffer):Promise<EdtSheets>{
 if(buffer.length>8*1024*1024||buffer.length<4||buffer.readUInt32LE(0)!==0x04034b50)fail('XLSX inválido o superior a 8 MB');
 const zip=await JSZip.loadAsync(buffer);
 let total=0;
 async function read(name:string,max=16*1024*1024){
 const entry=zip.file(name);if(!entry||entry.unsafeOriginalName&&entry.unsafeOriginalName!==name)fail('Parte XLSX no encontrada o inválida: '+name);
 const chunks:Buffer[]=[];let size=0;
 // Use the typed instance API for JSZip's legacy Node stream.
 const stream=new Readable().wrap(entry.nodeStream());
 try{for await(const raw of stream){const chunk:Buffer=Buffer.isBuffer(raw)?raw:Buffer.from(raw);size+=chunk.length;total+=chunk.length;if(size>max||total>32*1024*1024)fail('XML XLSX supera límite descomprimido');chunks.push(chunk)}}
 finally{stream.destroy()}
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
 }
 const sheets=workbook(await read('xl/workbook.xml',1024*1024));
 const rels=relations(await read('xl/_rels/workbook.xml.rels',1024*1024));
 const shared=[...rels.values()].filter(r=>r.type===REL+'/sharedStrings');if(shared.length>1)fail('Múltiples tablas de textos compartidos');
 const strings=shared.length?sharedStrings(await read(partPath(shared[0],'sharedStrings'))):[];
 const result:EdtSheets={};
 for(const name of wanted){
 const id=sheets.get(name);if(id===undefined)continue;
 result[name]=worksheet(await read(partPath(rels.get(id),'worksheet')),strings);
 }
 return result;
}
