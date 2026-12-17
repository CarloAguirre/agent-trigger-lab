import {createHmac,randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {isRepository,unifiedId,type PostgresEvidence} from '@agent/contracts';
import {executable,runCommand,userEnvironment,type Command} from './process.mjs';
import {ledgerSetup,ledgerRead,migrationBatch,unappliedMigrations,ProjectMigrationError,type SqlInventory} from './postgres-sql.mjs';
import type {ProgressSink} from './progress.mjs';
const image='postgres:16',destination='/var/lib/postgresql/data';
const hex=()=>randomBytes(32).toString('hex');
const passwordOf=(secret:string)=>createHmac('sha256',secret).update('acc-development-v1').digest('hex');
const fail=(message:string):never=>{throw Error(message)};
const asObject=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
function jsonOne(value:string){try{const a=JSON.parse(value);if(!Array.isArray(a)||a.length!==1)throw Error();return asObject(a[0])}catch{return fail('Project PostgreSQL container identity mismatch')}}
export function projectPostgresNames(projectId:string){
 if(!unifiedId(projectId))throw Error('Invalid PostgreSQL project binding');
 return {container:'acc-pg-'+projectId,volume:'acc-pg-data-'+projectId};
}
function labels(projectId:string,repository:string){return {'acc.project':projectId,'acc.repository':repository,'acc.kind':'project-postgres-v1'}}
function sameLabels(value:unknown,expected:Record<string,string>){const l=asObject(value);return Object.entries(expected).every(([k,v])=>l[k]===v)}
export function validatePostgresContainer(raw:unknown,projectId:string,repository:string){
 const c=asObject(raw),cfg=asObject(c.Config),host=asObject(c.HostConfig),mounts=c.Mounts,names=projectPostgresNames(projectId);
 if(c.Name!=='/'+names.container||cfg.Image!==image||!sameLabels(cfg.Labels,labels(projectId,repository))||host.Privileged!==false||host.NetworkMode!=='bridge'||(Array.isArray(host.Binds)&&host.Binds.length>0)||host.PidMode||host.IpcMode==='host'||!Array.isArray(mounts)||mounts.length!==1||asObject(mounts[0]).Type!=='volume'||asObject(mounts[0]).Name!==names.volume||asObject(mounts[0]).Destination!==destination||asObject(mounts[0]).RW!==true)fail('Project PostgreSQL container identity mismatch');
 const bindings=asObject(host.PortBindings),mapping=bindings['5432/tcp'];
 if(Object.keys(bindings).length!==1||!Array.isArray(mapping)||mapping.length!==1||asObject(mapping[0]).HostIp!=='127.0.0.1')fail('Project PostgreSQL container identity mismatch');
 const env=Array.isArray(cfg.Env)?cfg.Env.filter((v:unknown):v is string=>typeof v==='string'):[];
 const pass=env.filter((s:string)=>s.startsWith('POSTGRES_PASSWORD='));
 if(pass.length!==1||!/^POSTGRES_PASSWORD=[a-f0-9]{64}$/.test(pass[0])||!env.includes('POSTGRES_USER=acc_admin')||!env.includes('POSTGRES_DB=postgres'))fail('Project PostgreSQL container identity mismatch');
 const published=asObject(asObject(c.NetworkSettings).Ports)['5432/tcp'];
 const running=asObject(c.State).Running===true;
 const port=running&&Array.isArray(published)&&published.length===1&&asObject(published[0]).HostIp==='127.0.0.1'?Number(asObject(published[0]).HostPort):0;
 if(running&&(!Number.isInteger(port)||port<1024||port>65535))fail('Project PostgreSQL container identity mismatch');
 return {secret:pass[0].slice('POSTGRES_PASSWORD='.length),running,port};
}
type Options={projectId:string;repository:string;root:string;signal:AbortSignal;deadline:number;authorize:()=>Promise<void>;emit?:ProgressSink;command?:Command;existingOnly?:boolean};
export type DatabaseEnvironment={DATABASE_URL:string;TEST_DATABASE_URL?:string};
export function redactDatabaseOutput(output:string,env:DatabaseEnvironment){
 const uri=env.DATABASE_URL;let secret='';try{secret=new URL(uri).password}catch{}
 return output.split(uri).join('[database-url]').split(secret||'\0').join('[redacted]').replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi,'[database-url]');
}
export async function openProjectPostgres({projectId,repository,root,signal,deadline,authorize,emit=()=>{},command=runCommand,existingOnly=false}:Options){
 if(!isRepository(repository))fail('Invalid PostgreSQL project binding');
 const names=projectPostgresNames(projectId),expected=labels(projectId,repository);
 await authorize();
 const docker=await executable('docker');
 const env=Object.fromEntries(Object.entries(userEnvironment()).filter(([k])=>/^(?:path|home|userprofile|appdata|localappdata|systemroot|windir|comspec|pathext|temp|tmp|tmpdir|https_proxy|http_proxy|no_proxy|ssl_cert_file)$/i.test(k)));
 async function call(args:string[],input?:string,extra:NodeJS.ProcessEnv={}){
  await authorize();if(signal.aborted||Date.now()>=deadline)fail('Launch stopped or expired');
  return command(docker,args,{cwd:root,env:{...env,...extra},signal,timeout:Math.min(deadline-Date.now(),120000),input,maxBytes:512*1024});
 }
 const context=(await call(['context','show'])).stdout.trim();
 if(!/^[A-Za-z0-9_.-]{1,80}$/.test(context))fail('Project PostgreSQL requires a local Docker context');
 const endpoint=await call(['context','inspect',context,'--format','{{json .Endpoints.docker.Host}}']);
 let address:unknown;try{address=JSON.parse(endpoint.stdout.trim())}catch{}
 if(endpoint.code!==0||typeof address!=='string'||! /^(?:unix:\/\/\/[^\s]+|npipe:\/\/\/\/\.\/pipe\/[A-Za-z0-9_.-]+)$/.test(address))fail('Project PostgreSQL requires a local Docker context');
 const run=(args:string[],input?:string,extra?:NodeJS.ProcessEnv)=>call(['--context',context,...args],input,extra);
 async function ok(args:string[],input?:string,extra?:NodeJS.ProcessEnv){const v=await run(args,input,extra);if(v.code!==0)fail('Project PostgreSQL Docker operation failed');return v.stdout.trim()}
 await ok(['info','--format','{{.ServerVersion}}']);
 async function volume(){const v=await run(['volume','inspect',names.volume]);if(v.code!==0)return false;const o=jsonOne(v.stdout);if(o.Name!==names.volume||o.Driver!=='local'||Object.keys(asObject(o.Options)).length||!sameLabels(o.Labels,expected))fail('Project PostgreSQL volume identity mismatch');return true}
 let found=await run(['container','inspect',names.container]);
 if(found.code!==0){
  if(existingOnly)fail('Project PostgreSQL development container unavailable');
  if(await volume())fail('Project PostgreSQL volume exists without matching container');
  const labelArgs=Object.entries(expected).flatMap(([k,v])=>['--label',k+'='+v]);
  await ok(['volume','create',...labelArgs,names.volume]);
  await ok(['run','--detach','--pull=missing','--name',names.container,...labelArgs,'--network','bridge','--publish','127.0.0.1::5432','--mount','type=volume,source='+names.volume+',target='+destination,'--security-opt','no-new-privileges','--memory','768m','--pids-limit','256','--env','POSTGRES_USER=acc_admin','--env','POSTGRES_DB=postgres','--env','POSTGRES_PASSWORD',image],undefined,{POSTGRES_PASSWORD:hex()});
  found=await run(['container','inspect',names.container]);
 }
 if(found.code!==0||!await volume())fail('Project PostgreSQL container unavailable');
 let binding=validatePostgresContainer(jsonOne(found.stdout),projectId,repository);
 if(!binding.running){await ok(['start',names.container]);binding=validatePostgresContainer(jsonOne(await ok(['container','inspect',names.container])),projectId,repository)}
 let ready=false;
 for(let i=0;i<60;i++){
  const result=await run(['exec','--user','postgres',names.container,'pg_isready','-h','127.0.0.1','-U','acc_admin','-d','postgres']);
  if(result.code===0){ready=true;break}
  await delay(500,undefined,{signal});
 }
 if(!ready)fail('Project PostgreSQL readiness failed');
 const port=binding.port,devPassword=passwordOf(binding.secret);
 async function psql(role:string,db:string,sql:string,password:string|null,atomic=false){
  if(!/^[a-z][a-z0-9_]{0,62}$/.test(role)||! /^[a-z][a-z0-9_]{0,62}$/.test(db))fail('Invalid project PostgreSQL database identity');
  const result=await run(['exec','-i','--user','postgres',...(password?['--env','PGPASSWORD']:[]),names.container,'psql','-X','-qAt','-v','ON_ERROR_STOP=1',...(password?['-h','127.0.0.1']:[]),'-U',role,'-d',db,...(atomic?['--single-transaction']:[]),'-f','-'],sql,password?{PGPASSWORD:password}:{});
  return {ok:result.code===0,output:result.stdout.trim()};
 }
 async function admin(sql:string){const result=await psql('acc_admin','postgres',sql,null);if(!result.ok)fail('Project PostgreSQL administration failed');return result.output}
 async function roleAndDatabase(name:string,password:string){
  const role=await admin("SELECT (NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls AND rolcanlogin)::int FROM pg_roles WHERE rolname='"+name+"';");
  if(!role)await admin("CREATE ROLE "+name+" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+password+"';");
  else if(role!=='1')fail('Project PostgreSQL role identity mismatch');
  const owner=await admin("SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='"+name+"';");
  if(!owner)await admin('CREATE DATABASE '+name+' OWNER '+name+';');
  else if(owner!==name)fail('Project PostgreSQL database identity mismatch');
  await admin('REVOKE CONNECT ON DATABASE '+name+' FROM PUBLIC;');
  const probe=await psql(name,name,'SELECT current_user;',password);
  if(!probe.ok||probe.output!==name)fail('Project PostgreSQL connection failed');
 }
 if(!existingOnly){
  await admin('REVOKE CONNECT ON DATABASE postgres FROM PUBLIC; REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;');
  await roleAndDatabase('acc_app',devPassword);
 }else{
  const probe=await psql('acc_app','acc_app','SELECT current_user;',devPassword);
  if(!probe.ok||probe.output!=='acc_app')fail('Project PostgreSQL development database unavailable');
 }
 const url=(role:string,password:string,db:string)=>'postgresql://'+role+':'+password+'@127.0.0.1:'+port+'/'+db;
 const development:DatabaseEnvironment={DATABASE_URL:url('acc_app',devPassword,'acc_app')};
 emit('[ACC] ACC-DB-001 · PostgreSQL local disponible · puerto '+port+' · volumen persistente');
 async function migrate(inventory:SqlInventory,role:string,password:string,db:string,seed:boolean){
  const setup=await psql(role,db,ledgerSetup,password,true);if(!setup.ok)throw new ProjectMigrationError('ledger');
  const ledger=await psql(role,db,ledgerRead,password);if(!ledger.ok)throw new ProjectMigrationError('ledger');
  for(const m of unappliedMigrations(inventory,ledger.output)){
   const result=await psql(role,db,migrationBatch(m),password,true);
   if(!result.ok)throw new ProjectMigrationError(m.id);
  }
  if(seed&&inventory.seed){const result=await psql(role,db,inventory.seed,password,true);if(!result.ok)throw new ProjectMigrationError('seed')}
  emit('[ACC] ACC-DB-002 · Migraciones verificadas · '+inventory.migrations.length+' · '+(seed?'validación':'desarrollo'));
 }
 async function withValidation<T>(inventory:SqlInventory,operation:(environment:DatabaseEnvironment)=>Promise<T>):Promise<T>{
  if(existingOnly)fail('Project PostgreSQL development-only connection');
  const stale=Number(await admin("SELECT count(*) FROM pg_database WHERE datname ~ '^acc_t_[a-f0-9]{16}$';"));
  if(!Number.isSafeInteger(stale)||stale>=20)fail('Project PostgreSQL validation database limit reached');
  const name='acc_t_'+randomBytes(8).toString('hex'),password=hex();
  let created=false;
  try{
   if(await admin("SELECT (SELECT count(*) FROM pg_roles WHERE rolname='"+name+"') + (SELECT count(*) FROM pg_database WHERE datname='"+name+"');")!=='0')fail('Project PostgreSQL validation database identity mismatch');
   created=true;await roleAndDatabase(name,password);
   await migrate(inventory,name,password,name,true);
   const connection=url(name,password,name);
   return await operation({DATABASE_URL:connection,TEST_DATABASE_URL:connection});
  }finally{
   // Only dispose the unique ephemeral database allocated in this call. If
   // authorization is gone, leave it intact; never drop the development DB.
   if(created)try{await admin('DROP DATABASE IF EXISTS '+name+' WITH (FORCE);');await admin('DROP ROLE IF EXISTS '+name+';')}catch{emit('[ACC] PostgreSQL · base temporal conservada; limpieza pendiente')}
  }
 }
 async function migrateDevelopment(inventory:SqlInventory):Promise<PostgresEvidence>{
  if(existingOnly)fail('Project PostgreSQL development-only connection');
  await migrate(inventory,'acc_app',devPassword,'acc_app',false);
  return {schema:1,engine:'postgresql',migrationCount:inventory.migrations.length,migrationHash:inventory.hash,seeded:inventory.seed!==null,developmentReady:true,validation:'isolated-database'};
 }
 return {development,withValidation,migrateDevelopment};
}
