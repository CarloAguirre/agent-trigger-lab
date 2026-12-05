import {Module,type DynamicModule} from '@nestjs/common';
import {ProjectsModule} from './modules/projects/projects.module.js';
import type {ProjectStorePort} from './modules/projects/project-store.port.js';

@Module({})
export class AppModule {
 static register(store:ProjectStorePort):DynamicModule{
  return {module:AppModule,imports:[ProjectsModule.register(store)]};
 }
}
