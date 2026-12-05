import {ArgumentsHost,Catch,ExceptionFilter,HttpException} from '@nestjs/common';
import type {ServerResponse} from 'node:http';

export function sendLocalJson(res:ServerResponse,status:number,error:string){
 if(res.destroyed||res.writableEnded||res.headersSent)return;
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
 res.end(JSON.stringify({error}));
}

@Catch()
export class LocalHttpExceptionFilter implements ExceptionFilter {
 catch(exception:unknown,host:ArgumentsHost){
  const res=host.switchToHttp().getResponse<ServerResponse>();
  if(exception instanceof HttpException){
   const status=exception.getStatus(),body=exception.getResponse();
   const error=status>=500?'Internal server error':typeof body==='object'&&body!==null&&'error' in body&&typeof body.error==='string'?body.error:typeof body==='string'?body:'Solicitud inválida';
   sendLocalJson(res,status,error);
   return;
  }
  sendLocalJson(res,500,'Internal server error');
 }
}
