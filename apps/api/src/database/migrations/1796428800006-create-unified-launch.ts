import type {MigrationInterface,QueryRunner} from 'typeorm';
function namespace(q:QueryRunner){
 const o=q.connection.options;if(o.type!=='postgres')throw Error('PostgreSQL required');
 const s=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(s))throw Error('Invalid schema');return '"'+s+'"';
}
const phases="'WAITING_LINK','LINKED','PLAN_VALIDATED','RUNNING','PAUSED','STOPPED','EXPIRED'";
export class CreateUnifiedLaunch1796428800006 implements MigrationInterface{
 name='CreateUnifiedLaunch1796428800006';
 async up(q:QueryRunner){
  const s=namespace(q);
  await q.query(`CREATE TABLE ${s}.acc_unified_launches(
   id uuid PRIMARY KEY,
   project_id uuid NOT NULL REFERENCES ${s}.acc_projects(id) ON DELETE RESTRICT,
   version integer NOT NULL CHECK(version>=0),
   phase varchar(20) NOT NULL CHECK(phase IN (${phases})),
   record_hash varchar(64) NOT NULL CHECK(record_hash ~ '^[a-f0-9]{64}$'),
   record_json text NOT NULL CHECK(octet_length(record_json)<=131072)
  )`);
  await q.query(`CREATE UNIQUE INDEX acc_unified_launch_active_uq ON ${s}.acc_unified_launches ((1)) WHERE phase NOT IN ('STOPPED','EXPIRED')`);
  await q.query(`CREATE TABLE ${s}.acc_unified_launch_events(
   launch_id uuid NOT NULL REFERENCES ${s}.acc_unified_launches(id) ON DELETE RESTRICT,
   version integer NOT NULL CHECK(version>=0),
   phase varchar(20) NOT NULL CHECK(phase IN (${phases})),
   proposal_hash varchar(64) CHECK(proposal_hash ~ '^[a-f0-9]{64}$'),
   at timestamptz NOT NULL,
   PRIMARY KEY(launch_id,version)
  )`);
 }
 async down(q:QueryRunner){
  const s=namespace(q);
  if((await q.query(`SELECT id FROM ${s}.acc_unified_launches LIMIT 1`)).length)throw Error('Unified launch evidence cannot be rolled back automatically');
  await q.query(`DROP TABLE ${s}.acc_unified_launch_events`);
  await q.query(`DROP TABLE ${s}.acc_unified_launches`);
 }
}
