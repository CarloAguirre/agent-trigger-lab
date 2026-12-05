import {Module,type DynamicModule} from '@nestjs/common';
import {PLANNING_PORT,type PlanningPort} from './planning.port.js';
import {PlanningController} from './planning.controller.js';
import {PlanningService} from './planning.service.js';

@Module({})
export class PlanningModule {
 static register(port:PlanningPort):DynamicModule{
  return {module:PlanningModule,controllers:[PlanningController],providers:[PlanningService,{provide:PLANNING_PORT,useValue:port}]};
 }
}
