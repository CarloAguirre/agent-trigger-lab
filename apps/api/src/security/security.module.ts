import {Module,type DynamicModule} from '@nestjs/common';
import {APP_FILTER,APP_GUARD} from '@nestjs/core';
import {LocalSecurityPolicy} from './local-security.policy.js';
import {LocalSessionGuard} from './local-session.guard.js';
import {LocalHttpExceptionFilter} from './local-http.filter.js';

@Module({})
export class SecurityModule {
 static register(policy:LocalSecurityPolicy):DynamicModule{
  return {module:SecurityModule,providers:[
   {provide:LocalSecurityPolicy,useValue:policy},
   LocalSessionGuard,
   {provide:APP_GUARD,useExisting:LocalSessionGuard},
   {provide:APP_FILTER,useClass:LocalHttpExceptionFilter},
  ],exports:[LocalSecurityPolicy,LocalSessionGuard]};
 }
}
