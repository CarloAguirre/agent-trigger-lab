import {Module,type DynamicModule} from '@nestjs/common';
import {OrchestrationController} from './orchestration.controller.js';
import {OrchestrationService} from './orchestration.service.js';
import {ORCHESTRATION_PORT,type OrchestrationPort} from './orchestration.port.js';
@Module({})
export class OrchestrationModule {
 static register(port:OrchestrationPort):DynamicModule{
  return {module:OrchestrationModule,controllers:[OrchestrationController],providers:[OrchestrationService,{provide:ORCHESTRATION_PORT,useValue:port}]};
 }
}
