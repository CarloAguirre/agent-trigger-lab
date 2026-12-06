import type {DataSource} from 'typeorm';
import {RuntimeLease} from './runtime-lease.js';
let lease:RuntimeLease|undefined;
let dataSource:DataSource|undefined;

try{
 dataSource=(await import('./data-source.js')).default;
 await dataSource.initialize();
 lease=await RuntimeLease.acquire(dataSource,()=>{process.exitCode=1;});
 const migrations=await dataSource.runMigrations();
 console.log(migrations.length?'Applied migrations: '+migrations.map(m=>m.name).join(', '):'Database migrations already current');
}catch{
 console.error('Database migration failed. Check local PostgreSQL, configuration and permissions.');
 process.exitCode=1;
}finally{
 try{await lease?.release();}finally{if(dataSource?.isInitialized)await dataSource.destroy();}
}
