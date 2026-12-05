import {Module,type DynamicModule} from '@nestjs/common';
import {ProjectsModule} from './modules/projects/projects.module.js';
import type {ProjectStorePort} from './modules/projects/project-store.port.js';

import {IntegrationsModule} from './modules/integrations/integrations.module.js';
import type {IntegrationStorePort,ProjectAccessPort} from './modules/integrations/integration-store.port.js';

import {PlanningModule} from './modules/planning/planning.module.js';
import type {PlanningPort} from './modules/planning/planning.port.js';

import {OrchestrationModule} from './modules/orchestration/orchestration.module.js';
import type {OrchestrationPort} from './modules/orchestration/orchestration.port.js';

import {SecurityModule} from './security/security.module.js';
import type {LocalSecurityPolicy} from './security/local-security.policy.js';

@Module({})
export class AppModule {
 static register(store:ProjectStorePort,integrations:IntegrationStorePort,projects:ProjectAccessPort,planning:PlanningPort,orchestration:OrchestrationPort,security:LocalSecurityPolicy):DynamicModule{
  return {module:AppModule,imports:[SecurityModule.register(security),ProjectsModule.register(store),IntegrationsModule.register(integrations,projects),PlanningModule.register(planning),OrchestrationModule.register(orchestration)]};
 }
}
