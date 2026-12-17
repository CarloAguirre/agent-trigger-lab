import type {DataSource,EntityManager} from 'typeorm';
import {operationalRules,observeKnowledge,unifiedId,type KnowledgeRuleSummary} from '@agent/contracts';
export function createOperationalKnowledgeRepository(db:DataSource){
 const o=db.options;if(o.type!=='postgres')throw Error('PostgreSQL required');const schema=o.schema??'public';if(!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw Error('Invalid schema');
 const s='"'+schema+'"';
 async function seed(m:EntityManager){
  for(const rule of operationalRules){
   await m.query('INSERT INTO '+s+'.acc_knowledge_rules(rule_id,version,category,status,definition) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(rule_id,version) DO NOTHING',[rule.id,rule.version,rule.category,rule.status,JSON.stringify(rule)]);
   const rows=await m.query('SELECT rule_id FROM '+s+'.acc_knowledge_rules WHERE rule_id=$1 AND version=$2 AND category=$3 AND status=$4 AND definition=$5::jsonb',[rule.id,rule.version,rule.category,rule.status,JSON.stringify(rule)]);
   if(rows.length!==1)throw Error('Operational rule version conflict; increment version');
  }
 }
 async function record(m:EntityManager,logId:number,message:string){
  const observation=observeKnowledge(message);if(!observation)return;
  const table=observation.kind==='incident'?'acc_knowledge_incidents':'acc_knowledge_applications';
  await m.query('INSERT INTO '+s+'.'+table+'(log_id,rule_id,version,code,outcome) VALUES($1,$2,$3,$4,$5) ON CONFLICT(log_id) DO NOTHING',[logId,observation.ruleId,observation.version,observation.code,observation.outcome]);
  const rows=await m.query('SELECT log_id FROM '+s+'.'+table+' WHERE log_id=$1 AND rule_id=$2 AND version=$3 AND code=$4 AND outcome=$5',[logId,observation.ruleId,observation.version,observation.code,observation.outcome]);
  if(rows.length!==1)throw Error('Operational observation mismatch');
 }
 async function initialize(){
  await db.transaction(async m=>{await seed(m)});
 }
 async function summary(projectId:string):Promise<KnowledgeRuleSummary[]>{
  if(!unifiedId(projectId))throw Error('Invalid knowledge scope');
  return db.query('WITH a AS (SELECT k.rule_id,k.version,count(*)::int applications,count(*) FILTER(WHERE k.outcome=\'recovered\')::int recoveries,count(*) FILTER(WHERE k.outcome=\'verified\')::int verified FROM '+s+'.acc_knowledge_applications k JOIN '+s+'.acc_activity_log l ON l.id=k.log_id WHERE l.project_id=$1 GROUP BY k.rule_id,k.version), i AS (SELECT k.rule_id,k.version,count(*)::int incidents FROM '+s+'.acc_knowledge_incidents k JOIN '+s+'.acc_activity_log l ON l.id=k.log_id WHERE l.project_id=$1 GROUP BY k.rule_id,k.version) SELECT r.rule_id AS "ruleId",r.version,coalesce(a.applications,0) applications,coalesce(i.incidents,0) incidents,coalesce(a.recoveries,0) recoveries,coalesce(a.verified,0) verified FROM '+s+'.acc_knowledge_rules r LEFT JOIN a USING(rule_id,version) LEFT JOIN i USING(rule_id,version) WHERE a.applications IS NOT NULL OR i.incidents IS NOT NULL ORDER BY r.rule_id,r.version',[projectId]);
 }
 return {initialize,seed,record,summary};
}
