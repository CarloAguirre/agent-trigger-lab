import {Module,type DynamicModule} from '@nestjs/common';
import {INTEGRATION_STORE,PROJECT_ACCESS,type IntegrationStorePort,type ProjectAccessPort} from './integration-store.port.js';
import {IntegrationsController} from './integrations.controller.js';
import {IntegrationsService} from './integrations.service.js';

@Module({})
export class IntegrationsModule {
 static register(store:IntegrationStorePort,projects:ProjectAccessPort):DynamicModule{
  return {module:IntegrationsModule,controllers:[IntegrationsController],providers:[
   IntegrationsService,
   {provide:INTEGRATION_STORE,useValue:store},
   {provide:PROJECT_ACCESS,useValue:projects},
  ]};
 }
}
