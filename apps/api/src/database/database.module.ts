import {Module,type DynamicModule} from '@nestjs/common';
import {TypeOrmModule} from '@nestjs/typeorm';
import {databaseOptions,databaseEntities} from './database.options.js';
import {ProjectSnapshotRepository} from '../modules/projects/repositories/project-snapshot.repository.js';

import {IntegrationSnapshotRepository} from '../modules/integrations/repositories/integration-snapshot.repository.js';
import {PlanSnapshotRepository} from '../modules/planning/repositories/plan-snapshot.repository.js';

import {ExecutionSnapshotRepository} from '../modules/orchestration/repositories/execution-snapshot.repository.js';

import {HistoricalImportService} from './historical-import.service.js';

import {PostgresProjectStore} from '../modules/projects/repositories/postgres-project.store.js';

import {CurrentProjectStateRepository} from '../modules/projects/repositories/current-project-state.repository.js';
import {PostgresIntegrationStore} from '../modules/integrations/repositories/postgres-integration.store.js';
import {PostgresPlannerStore} from '../modules/planning/repositories/postgres-planner.store.js';

import {CurrentExecutionStateRepository} from '../modules/orchestration/repositories/current-execution-state.repository.js';

import {PostgresRunnerStore,PostgresPilotRunnerStore} from '../modules/orchestration/repositories/postgres-runner.store.js';

import {PostgresUnifiedLaunchStore} from '../modules/orchestration/repositories/postgres-unified-launch.store.js';

import {PostgresMultiExecutionStore} from '../modules/multi-agent/repositories/postgres-multi-execution.store.js';

const operationalProviders=[
 PostgresMultiExecutionStore,
 PostgresUnifiedLaunchStore,
 PostgresRunnerStore,
 PostgresPilotRunnerStore,
 CurrentExecutionStateRepository,
 CurrentProjectStateRepository,
 {provide:PostgresIntegrationStore,inject:[CurrentProjectStateRepository],useFactory:(current:CurrentProjectStateRepository)=>new PostgresIntegrationStore(current)},
 {provide:PostgresPlannerStore,inject:[CurrentProjectStateRepository],useFactory:(current:CurrentProjectStateRepository)=>new PostgresPlannerStore(current)},
];
@Module({})
export class DatabaseModule {
 static register(url:string|undefined,schema='public'):DynamicModule{
  return {module:DatabaseModule,
   imports:[TypeOrmModule.forRoot({...databaseOptions(url,schema),retryAttempts:1}),TypeOrmModule.forFeature(databaseEntities)],
   providers:[...operationalProviders,ProjectSnapshotRepository,PostgresProjectStore,IntegrationSnapshotRepository,PlanSnapshotRepository,ExecutionSnapshotRepository,HistoricalImportService],exports:[PostgresMultiExecutionStore,PostgresUnifiedLaunchStore,PostgresRunnerStore,PostgresPilotRunnerStore,CurrentExecutionStateRepository,CurrentProjectStateRepository,PostgresIntegrationStore,PostgresPlannerStore,ProjectSnapshotRepository,PostgresProjectStore,IntegrationSnapshotRepository,PlanSnapshotRepository,ExecutionSnapshotRepository,HistoricalImportService,TypeOrmModule]};
 }
}
