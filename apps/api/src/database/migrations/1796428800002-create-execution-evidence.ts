import type {MigrationInterface,QueryRunner} from 'typeorm';
function namespace(q:QueryRunner){
 const o=q.connection.options;if(o.type!=='postgres')throw Error('PostgreSQL required');
 const s=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(s))throw Error('Invalid database schema');return '"'+s+'"';
}
export class CreateExecutionEvidence1796428800002 implements MigrationInterface{
 name='CreateExecutionEvidence1796428800002';
 async up(q:QueryRunner){
  const s=namespace(q);
  await q.query(`CREATE TYPE ${s}.acc_runner_phase AS ENUM ('PREPARING','WAITING_COMMIT','WAITING_CI','COMPLETED','NEXT_READY','HUMAN_REQUIRED','PROJECT_COMPLETED','BLOCKED','CI_FAILED','INTERRUPTED','STOPPED','EXPIRED')`);
  await q.query(`CREATE TABLE ${s}.acc_execution_snapshots (
   project_id uuid NOT NULL, snapshot_hash varchar(64) NOT NULL CHECK(snapshot_hash ~ '^[a-f0-9]{64}$'),
   revision_hash varchar(64) NOT NULL, execution_id uuid NOT NULL,
   engine_schema smallint NOT NULL CHECK(engine_schema IN (1,2)), phase ${s}.acc_runner_phase NOT NULL,
   repository text NOT NULL, branch text NOT NULL, base varchar(40) NOT NULL CHECK(base ~ '^[a-f0-9]{40}$'),
   workflow_id bigint NOT NULL CHECK(workflow_id>0), proposal_hash varchar(64) NOT NULL CHECK(proposal_hash ~ '^[a-f0-9]{64}$'),
   state_json text NOT NULL CHECK(octet_length(state_json)<=8388608),
   PRIMARY KEY(project_id,snapshot_hash),
   CONSTRAINT acc_execution_plan_fk FOREIGN KEY(project_id,revision_hash) REFERENCES ${s}.acc_plan_revisions(project_id,revision_hash) ON DELETE RESTRICT
  )`);
  await q.query(`CREATE INDEX acc_execution_id_idx ON ${s}.acc_execution_snapshots(project_id,execution_id)`);
  const parent=`FOREIGN KEY(project_id,snapshot_hash) REFERENCES ${s}.acc_execution_snapshots(project_id,snapshot_hash) ON DELETE RESTRICT`;
  const source=`FOREIGN KEY(project_id,activity_id) REFERENCES ${s}.acc_edt_activities(project_id,id) ON DELETE RESTRICT`;
  const fields='project_id uuid NOT NULL, snapshot_hash varchar(64) NOT NULL, position integer NOT NULL CHECK(position>=0)';
  await q.query(`CREATE TABLE ${s}.acc_verification_runs (
   ${fields}, origin varchar(12) NOT NULL CHECK(origin IN ('history','repair','current')), activity_id text NOT NULL,
   commit varchar(40) NOT NULL CHECK(commit ~ '^[a-f0-9]{40}$'), run_id text CHECK(run_id ~ '^[0-9]+$'), conclusion text, at timestamptz,
   PRIMARY KEY(project_id,snapshot_hash,position,origin), ${parent}, ${source}
  )`);
  await q.query(`CREATE TABLE ${s}.acc_human_checkpoints (
   ${fields}, kind varchar(20) NOT NULL CHECK(kind IN ('acceptance','blocker_resolution','dependency_review')),
   activity_id text NOT NULL, evidence text NOT NULL, at timestamptz NOT NULL,
   PRIMARY KEY(project_id,snapshot_hash,position,kind), ${parent}, ${source}
  )`);
  await q.query(`CREATE TABLE ${s}.acc_execution_audit_events (
   ${fields}, phase ${s}.acc_runner_phase NOT NULL, at timestamptz NOT NULL,
   PRIMARY KEY(project_id,snapshot_hash,position), ${parent}
  )`);
 }
 async down(q:QueryRunner){
  const s=namespace(q);for(const t of ['acc_execution_audit_events','acc_human_checkpoints','acc_verification_runs','acc_execution_snapshots'])await q.query(`DROP TABLE ${s}.${t}`);
  await q.query(`DROP TYPE ${s}.acc_runner_phase`);
 }
}
