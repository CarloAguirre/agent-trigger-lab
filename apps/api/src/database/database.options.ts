import type {DataSourceOptions} from 'typeorm';
import {ProjectEntity} from '../modules/projects/entities/project.entity.js';
import {EdtImportEntity} from '../modules/projects/entities/edt-import.entity.js';
import {EdtStageEntity} from '../modules/projects/entities/edt-stage.entity.js';
import {EdtActivityEntity} from '../modules/projects/entities/edt-activity.entity.js';
import {CreateProjectEdt1796428800000} from './migrations/1796428800000-create-project-edt.js';

import {ProjectIntegrationEntity} from '../modules/integrations/entities/project-integration.entity.js';
import {PlanRevisionEntity} from '../modules/planning/entities/plan-revision.entity.js';
import {PlannedActivityEntity} from '../modules/planning/entities/planned-activity.entity.js';
import {ActivityDependencyEntity} from '../modules/planning/entities/activity-dependency.entity.js';
import {CreateIntegrationsPlanning1796428800001} from './migrations/1796428800001-create-integrations-planning.js';

import {ExecutionSnapshotEntity} from '../modules/orchestration/entities/execution-snapshot.entity.js';
import {VerificationRunEntity} from '../modules/orchestration/entities/verification-run.entity.js';
import {HumanCheckpointEntity} from '../modules/orchestration/entities/human-checkpoint.entity.js';
import {AuditEventEntity} from '../modules/orchestration/entities/audit-event.entity.js';
import {CreateExecutionEvidence1796428800002} from './migrations/1796428800002-create-execution-evidence.js';

import {IntegrationRevisionEntity} from '../modules/integrations/entities/integration-revision.entity.js';
import {ProjectCurrentStateEntity} from '../modules/projects/entities/project-current-state.entity.js';
import {CreateCurrentProjectState1796428800003} from './migrations/1796428800003-create-current-project-state.js';

import {ExecutionCurrentStateEntity} from '../modules/orchestration/entities/execution-current-state.entity.js';
import {CreateCurrentExecutionState1796428800004} from './migrations/1796428800004-create-current-execution-state.js';

import {StorageActivationEntity} from './entities/storage-activation.entity.js';
import {CreateStorageActivation1796428800005} from './migrations/1796428800005-create-storage-activation.js';

import {UnifiedLaunchEntity,UnifiedLaunchEventEntity} from '../modules/orchestration/entities/unified-launch.entity.js';
import {CreateUnifiedLaunch1796428800006} from './migrations/1796428800006-create-unified-launch.js';

import {MultiExecutionSnapshotEntity,MultiExecutionCurrentEntity} from '../modules/multi-agent/entities/multi-execution.entity.js';
import {CreateMultiExecution1796428800007} from './migrations/1796428800007-create-multi-execution.js';

export const databaseEntities=[MultiExecutionSnapshotEntity,MultiExecutionCurrentEntity,ProjectEntity,EdtImportEntity,EdtStageEntity,EdtActivityEntity,ProjectIntegrationEntity,PlanRevisionEntity,PlannedActivityEntity,ActivityDependencyEntity,ExecutionSnapshotEntity,VerificationRunEntity,HumanCheckpointEntity,AuditEventEntity,IntegrationRevisionEntity,ProjectCurrentStateEntity,ExecutionCurrentStateEntity,StorageActivationEntity,UnifiedLaunchEntity,UnifiedLaunchEventEntity];
export function databaseOptions(url:string|undefined,schema='public'):Extract<DataSourceOptions,{type:'postgres'}>{
 if(!url)throw Error('ACC_DATABASE_URL is required');
 let parsed:URL;
 try{parsed=new URL(url);}catch{throw Error('Invalid PostgreSQL connection URL');}
 if(!['postgres:','postgresql:'].includes(parsed.protocol)||!parsed.hostname||parsed.pathname.length<=1)throw Error('Invalid PostgreSQL connection URL');
 if(!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw Error('Invalid database schema');
 return {
  type:'postgres',url,schema,entities:databaseEntities,
  migrations:[CreateProjectEdt1796428800000,CreateIntegrationsPlanning1796428800001,CreateExecutionEvidence1796428800002,CreateCurrentProjectState1796428800003,CreateCurrentExecutionState1796428800004,CreateStorageActivation1796428800005,CreateUnifiedLaunch1796428800006,CreateMultiExecution1796428800007],migrationsTableName:'acc_migrations',
  synchronize:false,dropSchema:false,migrationsRun:false,logging:false,
  // Never silently drop a WHERE predicate when a caller supplies null or undefined.
  invalidWhereValuesBehavior:{null:'throw',undefined:'throw'},
  migrationsTransactionMode:'all',
  extra:{connectionTimeoutMillis:5000},
 };
}
