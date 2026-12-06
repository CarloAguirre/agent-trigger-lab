import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';

const apiRoot=fileURLToPath(new URL('../../',import.meta.url));
export interface ApiRuntimeSettings {stateRoot:string;databaseUrl:string|null}
export interface ApiConfig extends ApiRuntimeSettings {databaseUrl:string}
type Mode='runtime'|'test';
const keys={runtime:['ACC_DATABASE_URL','ACC_STATE_ROOT'],test:['ACC_TEST_DATABASE_URL','ACC_REQUIRE_DB_TESTS']} as const;
function readEnv(path:string):ReturnType<typeof parseEnv>|null{
 try{return parseEnv(readFileSync(path,'utf8'));}
 catch(error:unknown){if(error instanceof Error&&(error as NodeJS.ErrnoException).code==='ENOENT')return null;throw Error('Cannot read ACC environment configuration');}
}
/** Process overrides application file; root fallback only when that file is absent.
 *  Never import Docker or runtime credentials into the test profile. */
export function readApiEnvironment(mode:Mode,env:NodeJS.ProcessEnv=process.env,root=apiRoot):Record<string,string>{
 const specific=readEnv(join(root,mode==='runtime'?'.env':'.env.test'));
 const selected=specific??readEnv(join(root,'..','..','.env'))??{};
 const result:Record<string,string>={};
 for(const key of keys[mode]){
  const value=env[key]??selected[key];
  if(value!==undefined)result[key]=value;
 }
 return result;
}
export function loadApiConfig(env:NodeJS.ProcessEnv=process.env,root=apiRoot):ApiConfig{
 const values=readApiEnvironment('runtime',env,root),url=values.ACC_DATABASE_URL;
 if(!url)throw Error('ACC_DATABASE_URL is required; JSON fallback disabled');
 let target:URL;
 try{target=new URL(url);}catch{throw Error('Invalid PostgreSQL connection URL');}
 if(!['postgres:','postgresql:'].includes(target.protocol)||!['127.0.0.1','localhost'].includes(target.hostname)||target.pathname!=='/acc')throw Error('Use the local acc PostgreSQL database');
 const stateRoot=values.ACC_STATE_ROOT??join(homedir(),'.agent-trigger-lab');
 if(!stateRoot.trim())throw Error('ACC_STATE_ROOT must not be empty');
 return {stateRoot,databaseUrl:url};
}
