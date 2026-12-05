import type {MigrationInterface,QueryRunner} from 'typeorm';
function namespace(q:QueryRunner){
 const o=q.connection.options;if(o.type!=='postgres')throw Error('PostgreSQL required');
 const s=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(s))throw Error('Invalid schema');return '"'+s+'"';
}
export class CreateCurrentExecutionState1796428800004 implements MigrationInterface{
 name='CreateCurrentExecutionState1796428800004';
 async up(q:QueryRunner){
  const s=namespace(q);
  await q.query(`CREATE UNIQUE INDEX acc_execution_snapshot_engine_uq ON ${s}.acc_execution_snapshots(project_id,engine_schema,snapshot_hash)`);
  await q.query(`CREATE TABLE ${s}.acc_execution_current_state(
   project_id uuid NOT NULL,
   engine_schema smallint NOT NULL CHECK(engine_schema IN (1,2)),
   version integer NOT NULL CHECK(version>=0),
   snapshot_hash varchar(64) NOT NULL,
   PRIMARY KEY(project_id,engine_schema),
   CONSTRAINT acc_execution_current_snapshot_fk FOREIGN KEY(project_id,engine_schema,snapshot_hash)
     REFERENCES ${s}.acc_execution_snapshots(project_id,engine_schema,snapshot_hash) ON DELETE RESTRICT
  )`);
 }
 async down(q:QueryRunner){
  const s=namespace(q);
  await q.query(`DROP TABLE ${s}.acc_execution_current_state`);
  await q.query(`DROP INDEX ${s}.acc_execution_snapshot_engine_uq`);
 }
}
