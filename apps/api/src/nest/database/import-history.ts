import 'reflect-metadata';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {connect} from 'node:net';
import {NestFactory} from '@nestjs/core';
import {DatabaseModule} from './database.module.js';
import {HistoricalImportService} from './historical-import.service.js';
import {HistoricalImportError} from './historical-source.js';

function requireStopped(port:number):Promise<void>{
 return new Promise((resolve,reject)=>{
  const socket=connect({host:'127.0.0.1',port});
  socket.setTimeout(1500);
  socket.once('connect',()=>{socket.destroy();reject(new HistoricalImportError('Stop local services before importing (port '+port+')'));});
  socket.once('timeout',()=>{socket.destroy();reject(new HistoricalImportError('Cannot confirm local services are stopped'));});
  socket.once('error',(error:NodeJS.ErrnoException)=>{socket.destroy();if(error.code==='ECONNREFUSED')resolve();else reject(new HistoricalImportError('Cannot confirm local services are stopped'));});
 });
}
async function main(){
 const args=process.argv.slice(2);
 if(args.length!==0&&!(args.length===2&&args[0]==='--apply'&&/^[a-f0-9]{64}$/.test(args[1])))throw new HistoricalImportError('Usage: npm run db:import [-- --apply <diagnostic digest>]');
 const url=process.env.ACC_DATABASE_URL;
 let target:URL;
 try{target=new URL(url??'');}catch{throw new HistoricalImportError('ACC_DATABASE_URL is required');}
 if(!['postgres:','postgresql:'].includes(target.protocol)||!['127.0.0.1','localhost'].includes(target.hostname)||target.pathname!=='/acc')throw new HistoricalImportError('Historical import requires the local acc database');
 for(const port of [3000,8787,8788])await requireStopped(port);
 const root=process.env.ACC_STATE_ROOT??join(homedir(),'.agent-trigger-lab');
 const app=await NestFactory.createApplicationContext(DatabaseModule.register(url),{logger:false,abortOnError:false});
 try{
  const report=await app.get(HistoricalImportService).run(root,args[1]);
  console.log(JSON.stringify(report,null,2));
  console.log(report.mode==='diagnostic'?'Diagnostic rolled back; no persistent database writes. Apply explicitly with this digest.':'Historical snapshots committed; JSON remains authoritative. No sessions restored.');
 }finally{await app.close();}
}
try{await main();}catch(error:unknown){
 console.error(error instanceof HistoricalImportError?error.message:'Historical import failed. Check database, source and migrations.');
 process.exitCode=1;
}
