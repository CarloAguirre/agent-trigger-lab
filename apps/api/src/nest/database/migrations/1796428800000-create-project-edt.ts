import type {MigrationInterface,QueryRunner} from 'typeorm';

function namespace(q:QueryRunner){
 const options=q.connection.options;
 if(options.type!=='postgres')throw Error('PostgreSQL required');
 const schema=options.schema??'public';
 if(!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw Error('Invalid database schema');
 return '"'+schema+'"';
}

export class CreateProjectEdt1796428800000 implements MigrationInterface {
 name='CreateProjectEdt1796428800000';
 async up(q:QueryRunner):Promise<void>{
  const s=namespace(q);
  await q.query(`CREATE TYPE ${s}.acc_edt_import_status AS ENUM ('IMPORTED')`);
  await q.query(`CREATE TYPE ${s}.acc_activity_scope AS ENUM ('DEVELOPMENT','EXTERNAL')`);
  await q.query(`CREATE TABLE ${s}.acc_projects (
   id uuid PRIMARY KEY,
   name varchar(160) NOT NULL CHECK (length(trim(name)) > 0),
   status ${s}.acc_edt_import_status NOT NULL,
   created_at timestamptz NOT NULL
  )`);
  await q.query(`CREATE INDEX acc_projects_created_at_idx ON ${s}.acc_projects (created_at)`);
  await q.query(`CREATE TABLE ${s}.acc_edt_imports (
   project_id uuid PRIMARY KEY,
   filename varchar(200) NOT NULL,
   sha256 varchar(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
   sheet text NOT NULL,
   header_row integer NOT NULL CHECK (header_row > 0),
   assumptions jsonb NOT NULL CHECK (jsonb_typeof(assumptions) = 'array'),
   weekly jsonb NOT NULL CHECK (jsonb_typeof(weekly) = 'array'),
   warnings jsonb NOT NULL CHECK (jsonb_typeof(warnings) = 'array'),
   CONSTRAINT acc_edt_import_project_fk FOREIGN KEY (project_id) REFERENCES ${s}.acc_projects(id) ON DELETE RESTRICT
  )`);
  await q.query(`CREATE TABLE ${s}.acc_edt_stages (
   project_id uuid NOT NULL,
   code varchar(120) NOT NULL,
   position integer NOT NULL CHECK (position >= 0),
   title text NOT NULL,
   start_week integer,
   end_week integer,
   deliverable text NOT NULL,
   PRIMARY KEY(project_id,code),
   CONSTRAINT acc_edt_stage_import_fk FOREIGN KEY(project_id) REFERENCES ${s}.acc_edt_imports(project_id) ON DELETE RESTRICT,
   CHECK ((start_week IS NULL AND end_week IS NULL) OR (start_week IS NOT NULL AND end_week IS NOT NULL AND start_week >= 1 AND end_week >= start_week AND end_week <= 520))
  )`);
  await q.query(`CREATE UNIQUE INDEX acc_edt_stage_order_uq ON ${s}.acc_edt_stages(project_id,position)`);
  await q.query(`CREATE TABLE ${s}.acc_edt_activities (
   project_id uuid NOT NULL,
   id text NOT NULL,
   position integer NOT NULL CHECK (position >= 0),
   source_row integer NOT NULL CHECK (source_row > 0),
   wbs varchar(120) NOT NULL,
   stage varchar(120) NOT NULL,
   phase text NOT NULL,
   module text NOT NULL,
   submodule text NOT NULL,
   title text NOT NULL,
   source text NOT NULL,
   role varchar(120) NOT NULL,
   team varchar(120) NOT NULL,
   hours double precision NOT NULL CHECK (hours >= 0 AND hours <= 10000000),
   role_hours double precision NOT NULL CHECK (role_hours >= 0 AND role_hours <= 10000000),
   description text NOT NULL,
   scope ${s}.acc_activity_scope NOT NULL,
   status ${s}.acc_edt_import_status NOT NULL,
   PRIMARY KEY(project_id,id),
   CONSTRAINT acc_edt_activity_stage_fk FOREIGN KEY(project_id,stage) REFERENCES ${s}.acc_edt_stages(project_id,code) ON DELETE RESTRICT
  )`);
  await q.query(`CREATE UNIQUE INDEX acc_edt_activity_order_uq ON ${s}.acc_edt_activities(project_id,position)`);
  await q.query(`CREATE UNIQUE INDEX acc_edt_activity_row_uq ON ${s}.acc_edt_activities(project_id,source_row)`);
  await q.query(`CREATE INDEX acc_edt_activity_stage_idx ON ${s}.acc_edt_activities(project_id,stage)`);
 }
 async down(q:QueryRunner):Promise<void>{
  const s=namespace(q);
  // Explicit rollback only; this removes data in these tables.
  for(const table of ['acc_edt_activities','acc_edt_stages','acc_edt_imports','acc_projects'])await q.query(`DROP TABLE ${s}.${table}`);
  await q.query(`DROP TYPE ${s}.acc_activity_scope`);
  await q.query(`DROP TYPE ${s}.acc_edt_import_status`);
 }
}
