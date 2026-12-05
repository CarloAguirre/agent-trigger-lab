import {Module,type DynamicModule} from '@nestjs/common';
import {TypeOrmModule} from '@nestjs/typeorm';
import {databaseOptions,databaseEntities} from './database.options.js';
import {ProjectSnapshotRepository} from '../modules/projects/repositories/project-snapshot.repository.js';

import {IntegrationSnapshotRepository} from '../modules/integrations/repositories/integration-snapshot.repository.js';
import {PlanSnapshotRepository} from '../modules/planning/repositories/plan-snapshot.repository.js';

import {ExecutionSnapshotRepository} from '../modules/orchestration/repositories/execution-snapshot.repository.js';

@Module({})
export class DatabaseModule {
 static register(url:string|undefined,schema='public'):DynamicModule{
  return {module:DatabaseModule,
   imports:[TypeOrmModule.forRoot({...databaseOptions(url,schema),retryAttempts:1}),TypeOrmModule.forFeature(databaseEntities)],
   providers:[ProjectSnapshotRepository,IntegrationSnapshotRepository,PlanSnapshotRepository,ExecutionSnapshotRepository],exports:[ProjectSnapshotRepository,IntegrationSnapshotRepository,PlanSnapshotRepository,ExecutionSnapshotRepository,TypeOrmModule]};
 }
}
