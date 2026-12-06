import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,existsSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadApiConfig,readApiEnvironment} from '../apps/api/dist/config/api-config.js';
import {ConfigService} from '@nestjs/config';
import {createNestControl} from '../apps/api/dist/bootstrap.js';
const legacy='postgresql://acc:old_fixture@127.0.0.1:5456/acc';
const preferred='postgresql://acc:new_fixture@127.0.0.1:5456/acc';
const testing='postgresql://acc:test_fixture@127.0.0.1:5456/acc_test';
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'acc-env-')),api=join(root,'apps','api');mkdirSync(api,{recursive:true});
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 return {root,api,put:(path,text)=>writeFileSync(path,text)};
}
test('API and test configuration isolate profiles, preserve legacy fallback and honor explicit process overrides',t=>{
 const {root,api,put}=fixture(t);
 put(join(root,'.env'),'ACC_DATABASE_URL='+legacy+'\nACC_TEST_DATABASE_URL='+testing+'\nACC_POSTGRES_PASSWORD=compose_secret\n');
 assert.equal(loadApiConfig({},api).databaseUrl,legacy);
 assert.deepEqual(readApiEnvironment('test',{},api),{ACC_TEST_DATABASE_URL:testing});
 put(join(api,'.env'),'ACC_DATABASE_URL="'+preferred+'"\nACC_STATE_ROOT="fixture with spaces"\nACC_TEST_DATABASE_URL=not_allowed\nACC_POSTGRES_PASSWORD=not_allowed\n');
 assert.deepEqual(loadApiConfig({},api),{databaseUrl:preferred,stateRoot:'fixture with spaces'});
 assert.equal(loadApiConfig({ACC_DATABASE_URL:legacy},api).databaseUrl,legacy);
 put(join(api,'.env.test'),'ACC_TEST_DATABASE_URL='+testing+'\nACC_REQUIRE_DB_TESTS=1\nACC_DATABASE_URL=not_allowed\n');
 assert.deepEqual(readApiEnvironment('test',{},api),{ACC_TEST_DATABASE_URL:testing,ACC_REQUIRE_DB_TESTS:'1'});
 assert.deepEqual(readApiEnvironment('test',{ACC_REQUIRE_DB_TESTS:'0'},api),{ACC_TEST_DATABASE_URL:testing,ACC_REQUIRE_DB_TESTS:'0'});
 assert.deepEqual(Object.keys(readApiEnvironment('runtime',{},api)).sort(),['ACC_DATABASE_URL','ACC_STATE_ROOT']);
});
test('API configuration fails closed on missing or unsafe values without falling back to a different database',t=>{
 const {root,api,put}=fixture(t);
 put(join(root,'.env'),'ACC_DATABASE_URL='+legacy+'\n');
 put(join(api,'.env'),'ACC_STATE_ROOT=fixture\n');
 assert.throws(()=>loadApiConfig({},api),/ACC_DATABASE_URL is required/);
 for(const value of ['not_a_url_private_fixture','postgresql://acc:private_fixture@other.example/acc','postgresql://acc:private_fixture@127.0.0.1/other']){
  assert.throws(()=>loadApiConfig({ACC_DATABASE_URL:value},api),error=>!String(error).includes('private_fixture'));
 }
 put(join(api,'.env.test'),'ACC_REQUIRE_DB_TESTS=1\n');
 assert.deepEqual(readApiEnvironment('test',{},api),{ACC_REQUIRE_DB_TESTS:'1'});
});
test('Nest ConfigService receives the explicit runtime settings without loading a default database for fixtures',async t=>{
 const {root}=fixture(t);
 const runtime=await createNestControl({stateRoot:root,token:'a'.repeat(64)});
 try{
  const config=runtime.app.get(ConfigService);
  assert.deepEqual(config.get('acc'),{stateRoot:root,databaseUrl:null});
  assert.equal(config.get('ACC_DATABASE_URL'),undefined);
 }finally{await runtime.app.close();}
});

test('Test profile preload is not itself discovered as a test file',()=>{
 const repo=new URL('../',import.meta.url);
 const api=new URL('apps/api/',repo);
 const pkg=JSON.parse(readFileSync(new URL('package.json',repo),'utf8'));
 for(const key of ['test','db:test'])assert.match(pkg.scripts[key],/--import \.\/apps\/api\/dist\/config\/load-testing-env\.js --test/);
 for(const [dir,ext] of [['src','ts'],['dist','js']]){
  assert.equal(existsSync(new URL(dir+'/config/test-env.'+ext,api)),false);
  assert.equal(existsSync(new URL(dir+'/config/load-testing-env.'+ext,api)),true);
 }
});
