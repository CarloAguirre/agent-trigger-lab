import type {DataSource,QueryRunner} from 'typeorm';

export function runtimeLockKey(db:DataSource):string{
 const o=db.options;if(o.type!=='postgres')throw Error('PostgreSQL required');
 return 'acc-runtime:'+(o.schema??'public');
}
type ConnectionEvents={on(event:'error'|'end',listener:()=>void):unknown;removeListener(event:'error'|'end',listener:()=>void):unknown};
export class RuntimeLease{
 private valid=true;
 private closing:Promise<void>|undefined;
 private constructor(private readonly runner:QueryRunner,private readonly connection:ConnectionEvents,private readonly key:string,private readonly onLost:()=>void){
  connection.on('error',this.lost);connection.on('end',this.lost);
 }
 private lost=()=>{if(this.valid){this.valid=false;this.onLost();}};
 static async acquire(db:DataSource,onLost:()=>void):Promise<RuntimeLease>{
  const runner=db.createQueryRunner(),key=runtimeLockKey(db);
  try{
   const connection=await runner.connect() as ConnectionEvents;
   const rows=await runner.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired',[key]) as {acquired:boolean}[];
   if(rows[0]?.acquired!==true)throw Error('Another ACC runtime or offline operation owns PostgreSQL');
   return new RuntimeLease(runner,connection,key,onLost);
  }catch(error){await runner.release();throw error;}
 }
 assertOwned(){if(!this.valid||this.runner.isReleased)throw Error('ACC PostgreSQL ownership lost');}
 release():Promise<void>{
  return this.closing??=(async()=>{
   const valid=this.valid;this.valid=false;
   this.connection.removeListener('error',this.lost);this.connection.removeListener('end',this.lost);
   try{
    if(valid&&!this.runner.isReleased){
     const rows=await this.runner.query('SELECT pg_advisory_unlock(hashtextextended($1,0)) AS released',[this.key]) as {released:boolean}[];
     if(rows[0]?.released!==true)throw Error('ACC PostgreSQL ownership lost');
    }
   }finally{await this.runner.release();}
  })();
 }
}
export async function assertOfflineOwnership(manager:import('typeorm').EntityManager){
 const rows=await manager.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired',[runtimeLockKey(manager.connection)]) as {acquired:boolean}[];
 if(rows[0]?.acquired!==true)throw Error('Another ACC runtime or offline operation owns PostgreSQL');
}
