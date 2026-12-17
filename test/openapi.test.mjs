import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {createNestControl} from '../apps/api/dist/bootstrap.js';

test('OpenAPI describes native controllers and DTOs without bypassing local HTTP security',async t=>{
 const root=mkdtempSync(join(tmpdir(),'acc-openapi-'));
 const token='d'.repeat(64);
 const runtime=await createNestControl({stateRoot:root,token});
 t.after(async()=>{try{await runtime.app.close();}finally{rmSync(root,{recursive:true,force:true});}});
 await new Promise(resolve=>runtime.server.listen(0,'127.0.0.1',resolve));
 function request(path='/api/openapi.json',{auth=true,host='127.0.0.1:3000',origin,method='GET'}={}){
  return new Promise((resolve,reject)=>{
   const req=http.request({hostname:'127.0.0.1',port:runtime.server.address().port,path,method,headers:{Host:host,...(auth?{Authorization:'Bearer '+token}:{}),...(origin?{Origin:origin}:{})}},res=>{
    let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));
   });req.on('error',reject);req.end();
  });
 }
 assert.equal((await request(undefined,{auth:false})).status,401);
 assert.equal((await request(undefined,{host:'external.example'})).status,403);
 assert.equal((await request(undefined,{origin:'https://external.example'})).status,403);
 for(const path of ['/api/openapi.json/','/api/Openapi.json','/api/openapi.json?x=1'])assert.notEqual((await request(path)).status,200);
 assert.notEqual((await request(undefined,{method:'POST',origin:'http://127.0.0.1:3000'})).status,200);
 const result=await request();assert.equal(result.status,200);
 assert.equal(result.headers['cache-control'],'no-store');
 assert.equal(result.headers['x-content-type-options'],'nosniff');
 assert.match(result.headers['content-security-policy'],/default-src 'none'/);
 assert.ok(!result.body.includes(token)&&!result.body.includes(root));
 const doc=JSON.parse(result.body);
 assert.equal(doc.info.title,'Agent Control Center API');
 assert.deepEqual(doc.security,[{localSession:[]}]);
 assert.equal(doc.components.securitySchemes.localSession.scheme,'bearer');
 const expected={
  '/api/projects':'get','/api/projects/{id}':'get','/api/projects/import':'post',
  '/api/projects/{id}/runner/visual/{artifact}/{scenario}/{width}/{kind}':'get',
  ...Object.fromEntries(['','/repositories','/health','/options','/github','/chat','/pstack'].map((s,i)=>['/api/projects/{id}/integrations'+s,i<3?'get':'post'])),
  ...Object.fromEntries(['planner','planner/context','planner/proposal','planner/approve','planning-channel/dispatch','planning-channel/sync','planning-channel/cancel'].map((s,i)=>['/api/projects/{id}/'+s,i?'post':'get'])),
  ...Object.fromEntries(['','/start','/resume','/stop','/repair','/resolve-human','/review-dependencies'].map((s,i)=>['/api/projects/{id}/runner'+s,i?'post':'get']))
 };
 assert.deepEqual(Object.keys(doc.paths).sort(),Object.keys(expected).sort());
 for(const [path,method] of Object.entries(expected))assert.ok(doc.paths[path][method],path);
 const schemas=doc.components.schemas;
 assert.deepEqual(schemas.ProjectImportDto.required.sort(),['base64','filename','name']);
 assert.equal(schemas.ProjectImportDto.additionalProperties,false);
 assert.equal(schemas.GithubConfigDto.properties.workflowId.minimum,1);
 assert.equal(schemas.PlanProposalDto.properties.activities.items.$ref,'#/components/schemas/PlannedActivityDto');
 assert.ok(!schemas.PlannedActivityDto.required.includes('paths'));
 assert.equal(schemas.ReviewDependenciesDto.properties.selections.items.$ref,'#/components/schemas/DependencyReviewSelectionDto');
 assert.equal(schemas.EmptyRunnerDto.additionalProperties,false);
 assert.equal((await request('/api/docs')).status,404);
});
