import {Injectable} from '@nestjs/common';
import {InjectDataSource} from '@nestjs/typeorm';
import {DataSource} from 'typeorm';
import {ProjectSnapshotRepository} from '../modules/projects/repositories/project-snapshot.repository.js';
import {IntegrationSnapshotRepository} from '../modules/integrations/repositories/integration-snapshot.repository.js';
import {PlanSnapshotRepository} from '../modules/planning/repositories/plan-snapshot.repository.js';
import {CurrentExecutionStateRepository} from '../modules/orchestration/repositories/current-execution-state.repository.js';
import {CurrentProjectStateRepository} from '../modules/projects/repositories/current-project-state.repository.js';
import {assertOfflineOwnership} from './runtime-lease.js';
import {inspectHistoricalSource,assertUnchanged,backupHistoricalSource,HistoricalImportError} from './historical-source.js';

type Counter={inserted:number;unchanged:number};
type Report={mode:'diagnostic'|'apply';digest:string;projects:number;files:number;currentStates:Counter;executionStates:Counter;backup?:string;records:Record<'project'|'integration'|'plan'|'execution',Counter>};
const counter=():Counter=>({inserted:0,unchanged:0});
const migrationNames=['CreateProjectEdt1796428800000','CreateIntegrationsPlanning1796428800001','CreateExecutionEvidence1796428800002','CreateCurrentProjectState1796428800003','CreateCurrentExecutionState1796428800004'];

@Injectable()
export class HistoricalImportService{
 constructor(@InjectDataSource() private readonly db:DataSource,
  private readonly projects:ProjectSnapshotRepository,private readonly integrations:IntegrationSnapshotRepository,
  private readonly plans:PlanSnapshotRepository,private readonly executions:CurrentExecutionStateRepository,private readonly current:CurrentProjectStateRepository){}
 async run(root:string,expectedDigest?:string):Promise<Report>{
  const inventory=inspectHistoricalSource(root),mode=expectedDigest===undefined?'diagnostic':'apply';
  if(mode==='apply'&&expectedDigest!==inventory.digest)throw new HistoricalImportError('Source digest differs; repeat diagnostic');
  const report:Report={mode,digest:inventory.digest,projects:inventory.projects.length,files:inventory.files.length,currentStates:counter(),executionStates:counter(),records:{project:counter(),integration:counter(),plan:counter(),execution:counter()}};
  const rollback=new Error('Diagnostic rollback');
  let stage='database preflight',id='';
  try{
   await this.db.transaction(async manager=>{
    await assertOfflineOwnership(manager);
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['acc-historical-import']);
    const opts=this.db.options;
    if(opts.type!=='postgres')throw Error('PostgreSQL required');
    const schema=opts.schema??'public';
    if(!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw Error('Invalid schema');
    const applied=await manager.query('SELECT name FROM "'+schema+'".acc_migrations') as {name:string}[];
    if(migrationNames.some(name=>!applied.some(m=>m.name===name)))throw Error('Required migrations missing');
    if(mode==='apply'){
     stage='backup';
     assertUnchanged(inventory);
     report.backup=backupHistoricalSource(inventory);
    }
    for(const group of inventory.projects){
     id=group.project.id;
     stage='project';
     report.records.project[await this.projects.saveSnapshotInTransaction(manager,group.project)]++;
     if(group.integrations!==undefined){
      stage='integration';
      report.records.integration[await this.integrations.saveSnapshotInTransaction(manager,id,group.integrations)]++;
     }
     let revisionHash:string|undefined;
     if(group.planner!==undefined){
      stage='plan';
      const p=await this.plans.saveSnapshotInTransaction(manager,id,group.planner);
      revisionHash=p.revisionHash;report.records.plan[p.outcome]++;
     }
     stage='current state';
     report.currentStates[await this.current.initializeInTransaction(manager,id,group.integrations??{},revisionHash??null)]++;
     for(const runner of group.runners){
      stage='execution';
      if(!revisionHash)throw new HistoricalImportError('Missing historical plan: '+id);
      const e=await this.executions.initializeInTransaction(manager,revisionHash,runner);
      report.records.execution[e.snapshotOutcome]++;
      report.executionStates[e.pointerOutcome]++;
     }
    }
    id='';stage='source recheck';assertUnchanged(inventory);
    if(mode==='diagnostic')throw rollback;
   });
  }catch(error:unknown){
   if(error===rollback)return report;
   if(error instanceof HistoricalImportError)throw error;
   // Do not print SQL parameters, private record content, database URLs or stack traces.
   const reason=error instanceof Error&&/^(Existing .* snapshot differs; no overwrite|Execution does not match historical plan|Invalid context hash|EDT digest mismatch|Plan source activities mismatch|Unknown execution activity|Live authorization fields are not persisted|Unknown execution snapshot fields|Invalid runner snapshot)$/.test(error.message)?': '+error.message:'';
   throw new HistoricalImportError('Import rolled back at '+stage+(id?' for '+id:'')+reason+(report.backup?'; backup retained at '+report.backup:''));
  }
  return report;
 }
}
