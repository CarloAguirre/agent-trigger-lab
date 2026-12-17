import type {MigrationInterface,QueryRunner} from 'typeorm';
function namespace(q:QueryRunner){const o=q.connection.options;if(o.type!=='postgres')throw Error('PostgreSQL required');const s=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(s))throw Error('Invalid schema');return '"'+s+'"'}
export class CreateOperationalKnowledge1796428800008 implements MigrationInterface{
 name='CreateOperationalKnowledge1796428800008';
 async up(q:QueryRunner){const s=namespace(q);
  await q.query(`CREATE TABLE ${s}.acc_knowledge_rules(
   rule_id varchar(40) NOT NULL, version integer NOT NULL CHECK(version>0),
   category varchar(80) NOT NULL, status varchar(16) NOT NULL CHECK(status IN ('approved','deprecated')),
   definition jsonb NOT NULL, PRIMARY KEY(rule_id,version)
  )`);
  for(const table of ['acc_knowledge_incidents','acc_knowledge_applications']){
   await q.query(`CREATE TABLE ${s}.${table}(
    log_id integer PRIMARY KEY REFERENCES ${s}.acc_activity_log(id) ON DELETE RESTRICT,
    rule_id varchar(40) NOT NULL, version integer NOT NULL,
    code varchar(80) NOT NULL, outcome varchar(16) NOT NULL CHECK(outcome IN ('recorded','recovered','verified','failed')),
    FOREIGN KEY(rule_id,version) REFERENCES ${s}.acc_knowledge_rules(rule_id,version) ON DELETE RESTRICT
   )`);
  }
 }
 async down(q:QueryRunner){const s=namespace(q);
  for(const table of ['acc_knowledge_incidents','acc_knowledge_applications']){
   if((await q.query('SELECT log_id FROM '+s+'.'+table+' LIMIT 1')).length)throw Error('Operational knowledge evidence cannot be rolled back automatically');
  }
  if((await q.query('SELECT id FROM '+s+'.acc_activity_log LIMIT 1')).length)throw Error('Activity log evidence cannot be rolled back automatically');
  await q.query('DROP TABLE '+s+'.acc_knowledge_incidents');await q.query('DROP TABLE '+s+'.acc_knowledge_applications');await q.query('DROP TABLE '+s+'.acc_knowledge_rules');
 }
}
