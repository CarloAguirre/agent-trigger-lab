// Explicit operator command, executed from the linked target repository.
// Never create an infrastructure binding or run migrations from this entry.
import {execFileSync,spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {openProjectPostgres} from '../apps/mcp/dist/modules/claude/project-postgres.mjs';
import {repositoryFromOrigin} from '../apps/mcp/dist/modules/claude/worker.mjs';
import {validationEnvironment,executable} from '../apps/mcp/dist/modules/claude/process.mjs';
let home;
try{
 const root=process.cwd(),git=await executable('git');
 const read=args=>execFileSync(git,args,{cwd:root,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
 const branch=read(['branch','--show-current']),projectId=/^experiment\/project-([a-f0-9-]{36})$/.exec(branch)?.[1];
 const repository=repositoryFromOrigin(read(['remote','get-url','origin']));
 if(!projectId||!repository||resolve(root)!==resolve(read(['rev-parse','--show-toplevel'])))throw Error('Open the completed project integration branch at repository root');
 if(read(['status','--porcelain=v1','--untracked-files=all']))throw Error('Preserve local changes before starting the validated application');
 const signal=new AbortController().signal;
 const db=await openProjectPostgres({projectId,repository,root,signal,deadline:Date.now()+120000,authorize:async()=>{},existingOnly:true,emit:console.log});
 const dir=dirname(process.execPath),npm=[join(dir,'node_modules','npm','bin','npm-cli.js'),resolve(dir,'../lib/node_modules/npm/bin/npm-cli.js'),resolve(dir,'../share/nodejs/npm/bin/npm-cli.js'),resolve(dir,'../share/nodejs/npm/bin/npm-cli.cjs')].find(existsSync);
 if(!npm)throw Error('npm CLI unavailable');
 home=await mkdtemp(join(tmpdir(),'acc-project-dev-'));
 const child=spawn(process.execPath,[npm,'--ignore-scripts','run','dev:api'],{cwd:root,env:{...validationEnvironment(home),...db.development},stdio:'inherit',shell:false,windowsHide:true});
 await new Promise((ok,fail)=>{child.on('error',fail);child.on('exit',code=>{process.exitCode=code??1;ok()})});
}catch(e){console.error('ACC project development startup failed: '+(e instanceof Error?e.message:'unknown error'));process.exitCode=1}
finally{if(home)await rm(home,{recursive:true,force:true})}
