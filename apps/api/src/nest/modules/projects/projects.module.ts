import {Module,type DynamicModule} from '@nestjs/common';
import {PROJECT_STORE,type ProjectStorePort} from './project-store.port.js';
import {ProjectsController} from './projects.controller.js';
import {ProjectsService} from './projects.service.js';

@Module({})
export class ProjectsModule {
 static register(store:ProjectStorePort):DynamicModule {
  return {module:ProjectsModule,controllers:[ProjectsController],providers:[ProjectsService,{provide:PROJECT_STORE,useValue:store}]};
 }
}
