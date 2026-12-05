import {CanActivate,ExecutionContext,HttpException,Inject,Injectable} from '@nestjs/common';
import type {IncomingMessage} from 'node:http';
import {LocalSecurityPolicy} from './local-security.policy.js';

@Injectable()
export class LocalSessionGuard implements CanActivate {
 constructor(@Inject(LocalSecurityPolicy) private readonly policy:LocalSecurityPolicy){}
 canActivate(context:ExecutionContext):boolean{
  const denial=this.policy.check(context.switchToHttp().getRequest<IncomingMessage>(),true);
  if(denial)throw new HttpException({error:denial.error},denial.status);
  return true;
 }
}
