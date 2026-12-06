import type {MigrationInterface,QueryRunner} from 'typeorm';
function namespace(q:QueryRunner){
 const o=q.connection.options;if(o.type!=='postgres')throw Error('PostgreSQL required');
 const s=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(s))throw Error('Invalid schema');return '"'+s+'"';
}
export class CreateMultiExecution1796428800007 implements MigrationInterface{
 name='CreateMultiExecution1796428800007';
 async up(q:QueryRunner){
  const s=namespace(q);
  await q.query(`CREATE TABLE ${s}.acc_multi_execution_snapshots(
   project_id uuid NOT NULL, version integer NOT NULL CHECK(version>=0),
   execution_id uuid NOT NULL, revision_hash varchar(64) NOT NULL,
   snapshot_hash varchar(64) NOT NULL CHECK(snapshot_hash ~ '^[a-f0-9]{64}$'),
   state_json text NOT NULL CHECK(octet_length(state_json)<=1048576),
   PRIMARY KEY(project_id,version),
   FOREIGN KEY(project_id,revision_hash) REFERENCES ${s}.acc_plan_revisions(project_id,revision_hash) ON DELETE RESTRICT
  )`);
  await q.query(`CREATE TABLE ${s}.acc_multi_execution_current(
   project_id uuid PRIMARY KEY, version integer NOT NULL CHECK(version>=0),
   FOREIGN KEY(project_id,version) REFERENCES ${s}.acc_multi_execution_snapshots(project_id,version) ON DELETE RESTRICT
  )`);
 }
 async down(q:QueryRunner){
  const s=namespace(q);
  if((await q.query(`SELECT project_id FROM ${s}.acc_multi_execution_snapshots LIMIT 1`)).length)throw Error('Multi-agent execution evidence cannot be rolled back automatically');
  await q.query(`DROP TABLE ${s}.acc_multi_execution_current`);
  await q.query(`DROP TABLE ${s}.acc_multi_execution_snapshots`);
 }
}
