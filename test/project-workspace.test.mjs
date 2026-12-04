import test from 'node:test';
import http from 'node:http';
import {createControl} from '../src/control-server.mjs';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEDT,createProjects,summarize,sha256} from '../src/project-workspace.mjs';
const headers=['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Tech Lead','Desarrollador Fullstack','QA Engineer','HH base','Descripción específica'];
const detail=[['Proyecto sintético'],[],[],headers,
 ['T01.001','T01','Arquitectura','M','S','Diseño','','Tech Lead','Desarrollo',5,0,0,5,'Objetivo técnico'],
 ['T01.001','T01','Arquitectura','M','S','Implementar','','Desarrollador Fullstack','Desarrollo',0,12.5,0,12.5,'Entregable'],
 ['T01.001','T01','Arquitectura','M','S','Pruebas','','QA Engineer','QA',0,0,4,4,'Verificación']];
const sheets={EDT_Detalle:detail,Tramos:[[],[],[],['Tramo','Sección del proyecto','Entregable / alcance','Semana inicio','Semana fin'],['T01','Arquitectura','Diseño',1,3]],Supuestos:[['Tipo','Origen','Criterio / condición'],['Supuesto','EDT','No producción']],Roadmap_Semanal:[['Semana','Desarrollo','Fases activas'],['S01',5,'T01']]};
const digest=sha256(Buffer.from('synthetic'));
test('v6.4 preserves repeated WBS by row, profile and team without double counting',()=>{
 const parsed=parseEDT(sheets,digest);assert.equal(parsed.headerRow,4);assert.equal(parsed.activities.length,3);assert.equal(new Set(parsed.activities.map(a=>a.id)).size,3);assert.equal(parsed.activities[0].row,5);assert.equal(parsed.activities[2].scope,'EXTERNAL');assert.equal(parsed.activities[0].description,'Objetivo técnico');assert.equal(parsed.stages[0].end,3);assert.equal(parsed.assumptions[0].condition,'No producción');assert.equal(parsed.weekly[0].development,5);
 const s=summarize({id:'synthetic',name:'Test',...parsed});assert.equal(s.metrics.development,2);assert.equal(s.metrics.developmentHours,17.5);assert.equal(s.metrics.hours,21.5);assert.equal(s.metrics.external,1);
});
test('v6.4 rejects malformed rows and unknown headers; missing dates stay unknown',()=>{
 assert.throws(()=>parseEDT({},digest));assert.throws(()=>parseEDT({EDT_Detalle:[headers,['T1']]},digest));
 const bad=structuredClone(sheets);bad.EDT_Detalle[4][12]=-1;assert.throws(()=>parseEDT(bad,digest));
 const parsed=parseEDT({EDT_Detalle:detail},digest);assert.equal(parsed.stages[0].start,null);assert.equal(parsed.activities[0].status,'IMPORTED');
});
test('v6.4 imports actual XLSX bytes and persists independent local projects',async t=>{
 const root=mkdtempSync(join(tmpdir(),'edt-test-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const wb=new ExcelJS.Workbook();for(const [name,rows] of Object.entries(sheets)){const sheet=wb.addWorksheet(name);sheet.addRows(rows);}
 const path=join(root,'synthetic.xlsx');await wb.xlsx.writeFile(path);
 const out=JSON.parse(execFileSync(process.execPath,['--max-old-space-size=256',fileURLToPath(new URL('../src/edt-worker.mjs',import.meta.url)),path],{encoding:'utf8',timeout:30000}));
 const store=createProjects(root);const p=store.save({name:'Proyecto sintético',filename:'synthetic.xlsx',...out});
 assert.equal(store.get(p.id).activities.length,3);assert.equal(store.list()[0].metrics.developmentHours,17.5);
 assert.notEqual(store.save({name:'Otro proyecto',filename:'synthetic.xlsx',...out}).id,p.id);
 assert.throws(()=>store.get('../v62'));assert.throws(()=>store.save({name:'Test',filename:'../private.xlsx',...out}));
});
test('v6.4 project UI parses',()=>execFileSync(process.execPath,['--check',fileURLToPath(new URL('../control/projects.js',import.meta.url))]));

test('v6.4 authenticated local HTTP upload works without exposing project API to MCP',async t=>{
 const root=mkdtempSync(join(tmpdir(),'edt-api-'));
 const token='c'.repeat(64),{server,origin}=createControl({token,stateRoot:root});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));rmSync(root,{recursive:true,force:true})});
 const wb=new ExcelJS.Workbook();for(const [name,rows] of Object.entries(sheets))wb.addWorksheet(name).addRows(rows);
 const base64=Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');
 const body={name:'Proyecto local',filename:'test.xlsx',base64};
 function req(path,{data,authorized=true,originHeader=origin}={}){
 return new Promise((resolve,reject)=>{
 const payload=data===undefined?undefined:JSON.stringify(data);
 const r=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:data===undefined?'GET':'POST',headers:{Host:'127.0.0.1:8790',Origin:originHeader,...(authorized?{Authorization:'Bearer '+token}:{}),...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(raw)}))});r.on('error',reject);r.end(payload);
 });
 }
 assert.equal((await req('/api/projects')).data.projects.length,0);
 assert.equal((await req('/api/projects/import',{data:body,authorized:false})).status,401);
 assert.equal((await req('/api/projects/import',{data:body,originHeader:'https://public.example'})).status,403);
 assert.equal((await req('/api/projects/import',{data:{...body,base64:'dGVzdA=='}})).status,400);
 const created=await req('/api/projects/import',{data:body});assert.equal(created.status,201,JSON.stringify(created.data));
 const id=created.data.project.id;assert.equal(created.data.project.metrics.development,2);
 assert.equal((await req('/api/projects/'+id)).data.activities.length,3);
 assert.equal((await req('/api/projects')).data.projects.length,1);
 assert.equal((await req('/api/projects/'+id,{authorized:false})).status,401);
 assert.equal((await req('/mcp')).status,404);
});
