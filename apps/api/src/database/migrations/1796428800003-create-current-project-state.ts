import type {MigrationInterface,QueryRunner} from 'typeorm';
function namespace(q:QueryRunner){
 const o=q.connection.options;if(o.type!=='postgres')throw Error('PostgreSQL required');
 const s=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(s))throw Error('Invalid schema');return '"'+s+'"';
}
export class CreateCurrentProjectState1796428800003 implements MigrationInterface{
 name='CreateCurrentProjectState1796428800003';
 async up(q:QueryRunner){
  const s=namespace(q);
  await q.query(`CREATE TABLE ${s}.acc_integration_revisions(
   project_id uuid NOT NULL REFERENCES ${s}.acc_projects(id) ON DELETE RESTRICT,
   revision_id uuid NOT NULL,
   configuration jsonb NOT NULL CHECK(jsonb_typeof(configuration)='object'),
   PRIMARY KEY(project_id,revision_id)
  )`);
  await q.query(`CREATE TABLE ${s}.acc_project_current_state(
   project_id uuid PRIMARY KEY REFERENCES ${s}.acc_projects(id) ON DELETE RESTRICT,
   version integer NOT NULL CHECK(version>=0),
   integration_revision_id uuid NOT NULL,
   plan_revision_hash varchar(64),
   FOREIGN KEY(project_id,integration_revision_id) REFERENCES ${s}.acc_integration_revisions(project_id,revision_id) ON DELETE RESTRICT,
   FOREIGN KEY(project_id,plan_revision_hash) REFERENCES ${s}.acc_plan_revisions(project_id,revision_hash) ON DELETE RESTRICT
  )`);
 }
 async down(q:QueryRunner){
  const s=namespace(q);
  await q.query(`DROP TABLE ${s}.acc_project_current_state`);
  await q.query(`DROP TABLE ${s}.acc_integration_revisions`);
 }
}
