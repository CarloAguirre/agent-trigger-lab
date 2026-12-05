import type {MigrationInterface,QueryRunner} from 'typeorm';

function namespace(q:QueryRunner){
 const options=q.connection.options;
 if(options.type!=='postgres')throw Error('PostgreSQL required');
 const schema=options.schema??'public';
 if(!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw Error('Invalid database schema');
 return '"'+schema+'"';
}
export class CreateIntegrationsPlanning1796428800001 implements MigrationInterface {
 name='CreateIntegrationsPlanning1796428800001';
 async up(q:QueryRunner):Promise<void>{
  const s=namespace(q);
  await q.query(`CREATE TYPE ${s}.acc_planning_phase AS ENUM ('CONTEXT_READY','AWAITING_REVIEW','PLAN_REVIEWED')`);
  await q.query(`CREATE TYPE ${s}.acc_execution_mode AS ENUM ('AGENT','MIXED','HUMAN','EXTERNAL')`);
  await q.query(`CREATE TABLE ${s}.acc_project_integrations (
   project_id uuid PRIMARY KEY,
   github jsonb CHECK (github IS NULL OR jsonb_typeof(github)='object'),
   chat jsonb CHECK (chat IS NULL OR jsonb_typeof(chat)='object'),
   pstack jsonb CHECK (pstack IS NULL OR jsonb_typeof(pstack)='object'),
   CONSTRAINT acc_integration_project_fk FOREIGN KEY(project_id) REFERENCES ${s}.acc_projects(id) ON DELETE RESTRICT
  )`);
  await q.query(`CREATE TABLE ${s}.acc_plan_revisions (
   project_id uuid NOT NULL,
   revision_hash varchar(64) NOT NULL CHECK (revision_hash ~ '^[a-f0-9]{64}$'),
   context_hash varchar(64) NOT NULL CHECK (context_hash ~ '^[a-f0-9]{64}$'),
   proposal_hash varchar(64) CHECK (proposal_hash ~ '^[a-f0-9]{64}$'),
   phase ${s}.acc_planning_phase NOT NULL,
   created_at timestamptz NOT NULL,
   reviewed_at timestamptz,
   state_json text NOT NULL CHECK (octet_length(state_json) <= 524288),
   PRIMARY KEY(project_id,revision_hash),
   CONSTRAINT acc_plan_project_fk FOREIGN KEY(project_id) REFERENCES ${s}.acc_projects(id) ON DELETE RESTRICT,
   CHECK ((phase='CONTEXT_READY' AND proposal_hash IS NULL AND reviewed_at IS NULL)
       OR (phase='AWAITING_REVIEW' AND proposal_hash IS NOT NULL AND reviewed_at IS NULL)
       OR (phase='PLAN_REVIEWED' AND proposal_hash IS NOT NULL AND reviewed_at IS NOT NULL))
  )`);
  await q.query(`CREATE INDEX acc_plan_proposal_idx ON ${s}.acc_plan_revisions(project_id,proposal_hash)`);
  await q.query(`CREATE TABLE ${s}.acc_planned_activities (
   project_id uuid NOT NULL,
   revision_hash varchar(64) NOT NULL,
   activity_id text NOT NULL,
   position integer NOT NULL CHECK (position >= 0),
   mode ${s}.acc_execution_mode NOT NULL,
   objective text NOT NULL,
   validation text NOT NULL,
   acceptance jsonb NOT NULL CHECK (jsonb_typeof(acceptance)='array'),
   blockers jsonb NOT NULL CHECK (jsonb_typeof(blockers)='array'),
   principles jsonb NOT NULL CHECK (jsonb_typeof(principles)='array'),
   paths jsonb CHECK (paths IS NULL OR jsonb_typeof(paths)='array'),
   PRIMARY KEY(project_id,revision_hash,activity_id),
   CONSTRAINT acc_planned_revision_fk FOREIGN KEY(project_id,revision_hash) REFERENCES ${s}.acc_plan_revisions(project_id,revision_hash) ON DELETE RESTRICT,
   CONSTRAINT acc_planned_source_fk FOREIGN KEY(project_id,activity_id) REFERENCES ${s}.acc_edt_activities(project_id,id) ON DELETE RESTRICT
  )`);
  await q.query(`CREATE UNIQUE INDEX acc_planned_position_uq ON ${s}.acc_planned_activities(project_id,revision_hash,position)`);
  await q.query(`CREATE TABLE ${s}.acc_activity_dependencies (
   project_id uuid NOT NULL,
   revision_hash varchar(64) NOT NULL,
   activity_id text NOT NULL,
   depends_on_id text NOT NULL,
   position integer NOT NULL CHECK (position >= 0),
   PRIMARY KEY(project_id,revision_hash,activity_id,depends_on_id),
   CHECK (activity_id <> depends_on_id),
   CONSTRAINT acc_dependency_activity_fk FOREIGN KEY(project_id,revision_hash,activity_id) REFERENCES ${s}.acc_planned_activities(project_id,revision_hash,activity_id) ON DELETE RESTRICT,
   CONSTRAINT acc_dependency_target_fk FOREIGN KEY(project_id,revision_hash,depends_on_id) REFERENCES ${s}.acc_planned_activities(project_id,revision_hash,activity_id) ON DELETE RESTRICT
  )`);
  await q.query(`CREATE UNIQUE INDEX acc_dependency_position_uq ON ${s}.acc_activity_dependencies(project_id,revision_hash,activity_id,position)`);
 }
 async down(q:QueryRunner):Promise<void>{
  const s=namespace(q);
  for(const table of ['acc_activity_dependencies','acc_planned_activities','acc_plan_revisions','acc_project_integrations'])await q.query(`DROP TABLE ${s}.${table}`);
  await q.query(`DROP TYPE ${s}.acc_execution_mode`);
  await q.query(`DROP TYPE ${s}.acc_planning_phase`);
 }
}
