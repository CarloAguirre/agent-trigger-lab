import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {validate} from 'class-validator';
import {plainToInstance} from 'class-transformer';
import {createNestControl} from '../apps/api/dist/nest/bootstrap.js';
import {IntegrationsService} from '../apps/api/dist/nest/modules/integrations/integrations.service.js';
import {GithubConfigDto,ChatConfigDto,PstackConfigDto,RepositoryOptionsDto} from '../apps/api/dist/nest/modules/integrations/dto/integration.dto.js';
import {createProjects} from '../apps/api/src/project-workspace.mjs';
import {createIntegrations} from '../apps/api/src/integrations.mjs';
import {WEB_ORIGIN} from '@agent/contracts';

const repository='Example/project',branch='feature/work',sha='a'.repeat(40),workflow={id:123,name:'CI',path:'.github/workflows/ci.yml',state:'active'};
const github={repository,branch,workflowId:123};

test('Nest integration DTOs implement wire types and reject extra fields and invalid numbers',async()=>{
 for(const [Dto,valid,invalid] of [
  [GithubConfigDto,github,[{...github,workflowId:'123'},{...github,workflowId:0},{...github,workflowId:1.5},{...github,workflowId:Number.MAX_SAFE_INTEGER+1}]],
  [ChatConfigDto,{url:''},[{url:2}]],
  [PstackConfigDto,{repository:'Example/pstack',ref:'main'},[{repository:'Example/pstack'}]],
  [RepositoryOptionsDto,{repository},[{repository:null}]],
 ]){
  const check=value=>validate(plainToInstance(Dto,value),{whitelist:true,forbidNonWhitelisted:true});
  assert.equal((await check(valid)).length,0);
  for(const value of [...invalid,{...valid,extra:true}])assert.ok((await check(value)).length>0);
 }
});

test('Nest integration routes preserve authorization, validated selections and shared persisted state',async t=>{
 const stateRoot=mkdtempSync(join(tmpdir(),'nest-integrations-'));
 const project=createProjects(stateRoot).save({name:'Synthetic',filename:'sample.xlsx',digest:'b'.repeat(64),parsed:{headerRow:4,activities:[],stages:[],assumptions:[],weekly:[],warnings:[]}});
 const calls=[];
 const gh=async args=>{
  calls.push(args);assert.equal(args[0],'api');assert.equal(args.length,2);
  const p=args[1],repo={full_name:repository,private:true,default_branch:branch,permissions:{pull:true,push:true,admin:false}};
  if(p==='user')return {login:'example-user',token:'must-not-leak'};
  if(p.startsWith('user/repos?'))return [repo];
  if(p==='repos/'+repository)return repo;
  if(p==='repos/'+repository+'/branches?per_page=100')return [{name:branch,commit:{sha},protected:true}];
  if(p==='repos/'+repository+'/actions/workflows?per_page=100')return {workflows:[workflow,{id:124,state:'disabled_manually'}]};
  throw Error('Unexpected GitHub read');
 };
 const fetchLocal=async url=>({ok:true,json:async()=>url.endsWith('/mcp')?{result:{tools:[{name:'get_repair_v62'}]}}:{tunnels:[{public_url:'https://lab.example',config:{addr:'http://localhost:8787'}}]}});
 const token='d'.repeat(64);
 const {server,app}=await createNestControl({stateRoot,token,integrationOptions:{gh,fetchLocal}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));rmSync(stateRoot,{recursive:true,force:true})});
 const service=app.get(IntegrationsService);let reads=0;const old=service.get.bind(service);service.get=id=>{reads++;return old(id)};
 const base='/api/projects/'+project.id+'/integrations';
 function req(path,{data,raw,auth=true,origin=WEB_ORIGIN,host='127.0.0.1:3000',method,contentType='application/json'}={}){
  return new Promise((resolve,reject)=>{
   const body=raw??(data===undefined?undefined:JSON.stringify(data));
   const r=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:method??(body===undefined?'GET':'POST'),headers:{Host:host,...(origin?{Origin:origin}:{}),...(auth?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':contentType,'Content-Length':Buffer.byteLength(body)})}},res=>{
    let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(raw),raw}));
   });r.on('error',reject);r.end(body);
  });
 }
 assert.equal((await req(base,{auth:false})).status,401);
 assert.equal((await req(base,{host:'external.test'})).status,403);
 assert.equal((await req(base+'/github',{data:github,origin:null})).status,403);
 assert.equal((await req(base+'/github',{data:github,origin:'https://external.test'})).status,403);
 assert.equal(reads,0);assert.equal(calls.length,0);
 assert.deepEqual((await req(base)).body,{});assert.equal(reads,1);
 const missing='/api/projects/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/integrations';
 assert.equal((await req(missing+'/repositories')).status,400);
 assert.equal((await req(missing+'/github',{data:github})).status,400);
 assert.equal(calls.length,0);
 for(const data of [{...github,workflowId:'123'},{...github,extra:true},{...github,workflowId:0}])assert.equal((await req(base+'/github',{data})).status,400);
 assert.equal((await req(base+'/github',{raw:JSON.stringify(github).slice(0,-1)+',"__proto__":{}}'})).status,400);
 assert.equal((await req(base+'/chat',{data:{url:'x'.repeat(150001)}})).status,400);
 assert.equal((await req(base+'/chat',{raw:'{invalid'})).status,400);
 assert.equal((await req(base+'/chat',{data:{url:''},contentType:'text/plain'})).status,400);
 assert.equal(calls.length,0);
 const repos=await req(base+'/repositories');assert.equal(repos.status,200);assert.equal(repos.body.repositories[0].name,repository);assert.ok(!repos.raw.includes('must-not-leak'));
 const options=await req(base+'/options',{data:{repository}});assert.equal(options.status,200);assert.equal(options.body.workflows.length,1);
 assert.equal((await req(base+'/github',{data:{...github,workflowId:124}})).status,400);
 assert.equal((await req(base+'/github',{data:{...github,branch:'wrong'}})).status,400);
 assert.deepEqual(createIntegrations(stateRoot).get(project.id),{});
 assert.equal((await req(base+'/github',{data:github})).status,200);
 assert.equal((await req(base+'/chat',{data:{url:'https://chatgpt.com.evil.test/c/12345678-abcd'}})).status,400);
 assert.equal((await req(base+'/chat',{data:{url:''}})).status,200);
 assert.equal((await req(base+'/pstack',{data:{repository:'Example/pstack',ref:'main'}})).status,200);
 const saved=createIntegrations(stateRoot).get(project.id);
 assert.equal(saved.github.baseSha,sha);assert.equal(saved.chat.url,'');assert.equal(saved.pstack.ref,'main');
 assert.deepEqual((await req(base)).body,saved);
 const health=await req(base+'/health');assert.equal(health.status,200);assert.equal(health.body.mcpLocal,true);assert.equal(health.body.tunnelUrl,'https://lab.example/mcp');assert.equal(health.body.chatCommunication,'NOT_VERIFIED');
 assert.equal((await req(base+'/github')).status,405);
 assert.equal((await req(base+'/health',{data:{}})).status,405);
 assert.equal((await req('/api/projects/'+project.id+'/planner')).status,200);
});
