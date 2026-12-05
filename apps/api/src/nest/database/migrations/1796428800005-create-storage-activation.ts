import type {MigrationInterface,QueryRunner} from 'typeorm';
function namespace(q:QueryRunner){
 const o=q.connection.options;if(o.type!=='postgres')throw Error('PostgreSQL required');
 const s=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(s))throw Error('Invalid schema');return '"'+s+'"';
}
export class CreateStorageActivation1796428800005 implements MigrationInterface{
 name='CreateStorageActivation1796428800005';
 async up(q:QueryRunner){
  await q.query(`CREATE TABLE ${namespace(q)}.acc_storage_activation(
   id smallint PRIMARY KEY CHECK(id=1),
   activation_id uuid NOT NULL UNIQUE,
   source_digest varchar(64) NOT NULL CHECK(source_digest ~ '^[a-f0-9]{64}$'),
   activated_at timestamptz NOT NULL
  )`);
 }
 async down(q:QueryRunner){
  const table=namespace(q)+'.acc_storage_activation';
  const rows=await q.query('SELECT id FROM '+table);
  if(rows.length)throw Error('Activated PostgreSQL storage cannot be rolled back automatically');
  await q.query('DROP TABLE '+table);
 }
}
