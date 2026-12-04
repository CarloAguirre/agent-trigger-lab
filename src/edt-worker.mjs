import ExcelJS from 'exceljs';
import {readFileSync} from 'node:fs';
import {parseEDT,sha256} from './project-workspace.mjs';
const names=['EDT_Detalle','Tramos','Supuestos','Roadmap_Semanal'];
const path=process.argv[2];
try{
 const buffer=readFileSync(path);
 if(buffer.length>8*1024*1024||buffer.length<4||buffer.readUInt32LE(0)!==0x04034b50)throw Error('XLSX inválido o superior a 8 MB');
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(buffer);
 const sheets={};
 for(const name of names){
 const sheet=wb.getWorksheet(name);if(!sheet)continue;
 if(sheet.rowCount>5004||sheet.columnCount>64)throw Error('Hoja excede límites: '+name);
 const rows=[];
 for(let r=1;r<=sheet.rowCount;r++){
 const row=sheet.getRow(r);const values=[];
 for(let c=1;c<=sheet.columnCount;c++){
 const v=row.getCell(c).value;
 if(v===null||v===undefined||typeof v==='number'||typeof v==='string'){values.push(v??null);continue;}
 if(typeof v==='object'&&('formula'in v||'sharedFormula'in v)){if(v.result===undefined)throw Error('Fórmula sin resultado guardado: '+name+' '+r+':'+c);values.push(v.result);continue;}
 if(typeof v==='object'&&Array.isArray(v.richText)){values.push(v.richText.map(x=>x.text).join(''));continue;}
 if(typeof v==='object'&&typeof v.text==='string'){values.push(v.text);continue;}
 throw Error('Tipo de celda no soportado: '+name+' '+r+':'+c);
 }
 rows.push(values);
 }
 sheets[name]=rows;
 }
 const digest=sha256(buffer);const parsed=parseEDT(sheets,digest);
 process.stdout.write(JSON.stringify({digest,parsed}));
}catch(e){console.error(String(e.message).slice(0,400));process.exitCode=1;}
