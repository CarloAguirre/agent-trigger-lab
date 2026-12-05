import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isProjectImportRequest} from '@agent/contracts';
import {summarize} from './project-workspace.mjs';
const exec=promisify(execFile);
const root=fileURLToPath(new URL('../../../',import.meta.url));

export async function readProjectWorkbook(data){
 if(!isProjectImportRequest(data))throw Error('Solicitud de importación inválida');
 const file=Buffer.from(data.base64,'base64');
 if(!file.length||file.length>8*1024*1024)throw Error('Máximo 8 MB');
 const temp=mkdtempSync(join(tmpdir(),'agent-edt-'));
 try{
  const target=join(temp,'import.xlsx');writeFileSync(target,file);
  const result=await exec(process.execPath,['--max-old-space-size=256',join(root,'apps/api/src/edt-worker.mjs'),target],{cwd:root,timeout:30000,maxBuffer:32*1024*1024,windowsHide:true});
  return {name:data.name,filename:data.filename,...JSON.parse(result.stdout)};
 }finally{rmSync(temp,{recursive:true,force:true})}
}

export async function importProjectWorkbook(projects,data){
 return summarize(await projects.save(await readProjectWorkbook(data)));
}
