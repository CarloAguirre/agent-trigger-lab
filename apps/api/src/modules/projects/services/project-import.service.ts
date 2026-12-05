import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isProjectImportRequest,type ProjectImportRequest,type ProjectSummary} from '@agent/contracts';
import {summarize,type ProjectSnapshotInput,type ProjectStore} from '../domain/project-snapshot.js';
const exec=promisify(execFile);
const root=fileURLToPath(new URL('../../../../../../',import.meta.url));

export async function readProjectWorkbook(data:ProjectImportRequest):Promise<ProjectSnapshotInput>{
 if(!isProjectImportRequest(data))throw Error('Solicitud de importación inválida');
 const file=Buffer.from(data.base64,'base64');
 if(!file.length||file.length>8*1024*1024)throw Error('Máximo 8 MB');
 const temp=mkdtempSync(join(tmpdir(),'agent-edt-'));
 try{
  const target=join(temp,'import.xlsx');writeFileSync(target,file);
  const result=await exec(process.execPath,['--max-old-space-size=256',fileURLToPath(new URL('../infrastructure/edt-worker.js',import.meta.url)),target],{cwd:root,timeout:30000,maxBuffer:32*1024*1024,windowsHide:true});
  return {name:data.name,filename:data.filename,...JSON.parse(result.stdout) as Pick<ProjectSnapshotInput,'digest'|'parsed'>};
 }finally{rmSync(temp,{recursive:true,force:true})}
}

export async function importProjectWorkbook(projects:ProjectStore,data:ProjectImportRequest):Promise<ProjectSummary>{
 return summarize(await projects.save(await readProjectWorkbook(data)));
}
