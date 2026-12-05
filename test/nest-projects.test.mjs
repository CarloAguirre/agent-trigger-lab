import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import ExcelJS from 'exceljs';
import {validate} from 'class-validator';
import {plainToInstance} from 'class-transformer';
import {createNestControl} from '../apps/api/dist/bootstrap.js';
import {ProjectImportDto} from '../apps/api/dist/modules/projects/dto/project-import.dto.js';
import {ProjectsService} from '../apps/api/dist/modules/projects/projects.service.js';
import {WEB_ORIGIN} from '@agent/contracts';

test('Nest project DTO validates shared constraints without coercion',async()=>{
 const data={name:'Demo',filename:'demo.xlsx',base64:'eA=='};
 const check=async value=>validate(plainToInstance(ProjectImportDto,value),{whitelist:true,forbidNonWhitelisted:true});
 assert.equal((await check(data)).length,0);
 for(const bad of [{...data,name:' '},{...data,name:123},{...data,filename:'../demo.xlsx'},{...data,base64:'bad value'},{...data,extra:true}]){
  assert.ok((await check(bad)).length>0);
 }
});

test('Nest project routes import real XLSX and retain the local security boundary and legacy routes',async t=>{
 const stateRoot=mkdtempSync(join(tmpdir(),'nest-projects-'));
 const token='a'.repeat(64);
 const {server,app}=await createNestControl({token,stateRoot});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));rmSync(stateRoot,{recursive:true,force:true})});
 const service=app.get(ProjectsService);
 let calls=0;const original=service.list.bind(service);service.list=()=>{calls++;return original()};
 function req(path,{data,auth=true,origin=WEB_ORIGIN,host='127.0.0.1:3000',contentType='application/json'}={}){
  return new Promise((resolve,reject)=>{
   const body=data===undefined?undefined:JSON.stringify(data);
   const request=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:body===undefined?'GET':'POST',headers:{Host:host,...(origin?{Origin:origin}:{}),...(auth?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':contentType,'Content-Length':Buffer.byteLength(body)})}},res=>{
    let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(raw),headers:res.headers}));
   });request.on('error',reject);request.end(body);
  });
 }
 assert.equal((await req('/api/projects',{auth:false})).status,401);
 assert.equal((await req('/api/projects',{host:'external.test'})).status,403);
 assert.equal((await req('/api/projects',{origin:'https://external.test'})).status,403);
 assert.equal(calls,0);
 const list=await req('/api/projects');assert.deepEqual(list.body,{projects:[]});assert.equal(calls,1);assert.equal(list.headers['cache-control'],'no-store');assert.equal(list.headers['x-powered-by'],undefined);
 const wb=new ExcelJS.Workbook();
 wb.addWorksheet('EDT_Detalle').addRows([['WBS','Tramo','Fase','Módulo','Submódulo','Actividad / entregable','Fuente','Perfil','Equipo Kora','Desarrollador Fullstack','HH base','Descripción específica'],['T01','T01','Dev','M','S','Implementar','','Desarrollador Fullstack','Desarrollo',5,5,'Demo']]);
 const data={name:'Nest Demo',filename:'demo.xlsx',base64:Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')};
 const path='/api/projects/import';
 assert.equal((await req(path,{data,auth:false})).status,401);
 assert.equal((await req(path,{data,origin:null})).status,403);
 assert.equal((await req(path,{data,origin:'https://external.test'})).status,403);
 assert.equal((await req(path,{data,contentType:'text/plain'})).status,400);
 for(const bad of [{...data,extra:true},{...data,name:123},{...data,filename:'../demo.xlsx'},{...data,base64:'eA=='}]){
  assert.equal((await req(path,{data:bad})).status,400);
 }
 assert.deepEqual((await req('/api/projects')).body,{projects:[]});
 const created=await req(path,{data});assert.equal(created.status,201,JSON.stringify(created.body));
 const id=created.body.project.id;
 assert.equal(created.body.project.metrics.hours,5);
 assert.equal((await req('/api/projects/'+id)).body.activities[0].wbs,'T01');
 assert.equal((await req('/api/projects')).body.projects.length,1);
 assert.equal((await req('/api/projects/'+id+'/integrations')).status,200);
 assert.equal((await req('/api/projects/')).status,404);
 assert.equal((await req('/mcp')).status,404);
});
