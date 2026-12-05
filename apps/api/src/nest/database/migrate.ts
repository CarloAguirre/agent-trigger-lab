import dataSource from './data-source.js';

try{
 await dataSource.initialize();
 const migrations=await dataSource.runMigrations();
 console.log(migrations.length?'Applied migrations: '+migrations.map(m=>m.name).join(', '):'Database migrations already current');
}catch{
 console.error('Database migration failed. Check local PostgreSQL, configuration and permissions.');
 process.exitCode=1;
}finally{
 if(dataSource.isInitialized)await dataSource.destroy();
}
