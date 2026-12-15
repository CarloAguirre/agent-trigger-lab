import type {MigrationInterface,QueryRunner} from 'typeorm';
function namespace(q:QueryRunner){const o=q.connection.options;if(o.type!=='postgres')throw Error('PostgreSQL required');const s=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(s))throw Error('Invalid schema');return '"'+s+'"'}
export class CreateActivityLog1796428800007 implements MigrationInterface{
 name='CreateActivityLog1796428800007';
 async up(q:QueryRunner){const s=namespace(q);await q.query(`CREATE TABLE ${s}.acc_activity_log(
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 launch_id uuid NOT NULL REFERENCES ${s}.acc_unified_launches(id) ON DELETE RESTRICT,
 project_id uuid NOT NULL REFERENCES ${s}.acc_projects(id) ON DELETE RESTRICT,
 activity_id text,
 seq integer NOT NULL CHECK(seq>0),
 at timestamptz NOT NULL,
 message varchar(400) NOT NULL CHECK(length(message)>0),
 UNIQUE(launch_id,seq),
 FOREIGN KEY(project_id,activity_id) REFERENCES ${s}.acc_edt_activities(project_id,id) ON DELETE RESTRICT
 )`);await q.query(`CREATE INDEX acc_activity_log_project_idx ON ${s}.acc_activity_log(project_id,activity_id,id)`)}
 async down(q:QueryRunner){const s=namespace(q);if((await q.query(`SELECT id FROM ${s}.acc_activity_log LIMIT 1`)).length)throw Error('Activity log evidence cannot be rolled back automatically');await q.query(`DROP TABLE ${s}.acc_activity_log`)}
}
