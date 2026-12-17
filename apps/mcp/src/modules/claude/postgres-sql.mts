import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {join} from 'node:path';
export const migrationDirectory='apps/api/src/migrations';
export const seedPath='apps/api/src/seed.sql';
export const postgresInstruction='Perfil PostgreSQL local disponible y autorizado. Su selección ofrece infraestructura, no añade requisitos funcionales. Usa PostgreSQL solo cuando la EDT o los requisitos aprobados lo necesiten; cero migraciones es válido. No inventes tablas, migraciones, persistencia ni tareas para satisfacer el perfil. ACC crea su propio contenedor y volumen por proyecto; no ejecuta Docker Compose ni comandos del modelo. Si el backend usa PostgreSQL, usa process.env.DATABASE_URL sin credenciales incrustadas. Si se necesitan cambios de esquema, usa migraciones SQL transaccionales e incrementales en apps/api/src/migrations/0001_nombre.sql (numeración consecutiva), opcional apps/api/src/seed.sql para datos sintéticos de validación. ACC las aplica con un rol no superusuario antes de pruebas y aplica las migraciones verificadas al entorno de desarrollo. No uses synchronize, DROP DATABASE, comandos psql con barra invertida, transacciones explícitas ni servicios externos. Usa dependencias de registro con versiones exactas solo en manifests autorizados. No alteres scripts existentes salvo añadir literalmente el nuevo test del workspace web al final de npm test raíz; si el frontend no tiene test, admite vitest run con vitest fijado en devDependencies, únicamente cuando ambos manifests estén autorizados. Conserva build, dev, hooks y todas las pruebas anteriores; no agregues otros comandos; si existe package-lock.json y cambian dependencias, incluye su ruta exacta para que ACC actualice el lock. Cuando los requisitos aprobados exijan persistencia PostgreSQL, escribe las pruebas de integración pertinentes contra DATABASE_URL que verifiquen ese comportamiento. No sustituyas una persistencia requerida por una implementación en memoria que oculte una falla de conexión. No pidas credenciales ni terminal.';
const digest=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
export type Migration={id:string;sha:string;sql:string};
export interface SqlInventory {migrations:Migration[];seed:string|null;hash:string}
export class ProjectMigrationError extends Error {constructor(id:string){super('Project PostgreSQL migration failed: '+id);this.name='ProjectMigrationError'}}
const invalid=()=>Error('Invalid project PostgreSQL SQL inventory');
async function readSql(root:string,path:string){
 let current=root;const parts=path.split('/');
 for(let i=0;i<parts.length;i++){current=join(current,parts[i]);const st=await lstat(current).catch(()=>{throw invalid()});if(st.isSymbolicLink()||(i===parts.length-1?!st.isFile()||st.size>256*1024:!st.isDirectory()))throw invalid()}
 const bytes=await readFile(current),sql=bytes.toString('utf8');
 // This SQL-only interface deliberately does not support psql metacommands,
 // backslash escapes or explicit transaction control.
 if(!Buffer.from(sql,'utf8').equals(bytes)||!sql.trim()||/[\0\\]/.test(sql)||/(?:^|;)\s*(?:COMMIT|ROLLBACK|START\s+TRANSACTION|BEGIN\s*(?:;|TRANSACTION|WORK))\b/i.test(sql))throw invalid();
 return sql.replace(/\r\n/g,'\n');
}
export async function readSqlInventory(root:string,git:(args:string[])=>Promise<string>):Promise<SqlInventory>{
 const raw=await git(['ls-files','-z','--cached','--others','--exclude-standard','--',migrationDirectory,seedPath]);
 if(raw&&!raw.endsWith('\0'))throw invalid();
 const paths=raw?[...new Set(raw.slice(0,-1).split('\0'))].sort():[];
 const migrations:Migration[]=[];let seed:string|null=null;
 if(paths.length>101)throw invalid();
 for(const path of paths){
  if(path===seedPath){seed=await readSql(root,path);continue}
  const m=/^apps\/api\/src\/migrations\/(\d{4}_[a-z][a-z0-9_]{0,63})\.sql$/.exec(path);
  if(!m||Number(m[1].slice(0,4))!==migrations.length+1)throw invalid();
  const sql=await readSql(root,path);migrations.push({id:m[1],sha:digest(sql),sql});
 }
 return {migrations,seed,hash:digest(JSON.stringify(migrations.map(m=>[m.id,m.sha])))};
}
export function unappliedMigrations(inventory:SqlInventory,ledger:string){
 const rows=ledger?ledger.split(/\r?\n/):[];
 if(rows.length>inventory.migrations.length)throw Error('Project PostgreSQL migration history changed');
 for(let i=0;i<rows.length;i++){
  const m=inventory.migrations[i];
  if(rows[i]!==m.id+'|'+m.sha)throw Error('Project PostgreSQL migration history changed');
 }
 return inventory.migrations.slice(rows.length);
}
export const ledgerSetup='CREATE SCHEMA IF NOT EXISTS acc_migration; CREATE TABLE IF NOT EXISTS acc_migration.history (id text PRIMARY KEY, sha text NOT NULL);';
export const ledgerRead="SELECT id || '|' || sha FROM acc_migration.history ORDER BY id;";
export function migrationBatch(m:Migration){
 if(!/^\d{4}_[a-z][a-z0-9_]{0,63}$/.test(m.id)||!/^[a-f0-9]{64}$/.test(m.sha)||digest(m.sql)!==m.sha)throw invalid();
 return m.sql+'\n;\nINSERT INTO acc_migration.history(id,sha) VALUES (\''+m.id+'\',\''+m.sha+'\');';
}
