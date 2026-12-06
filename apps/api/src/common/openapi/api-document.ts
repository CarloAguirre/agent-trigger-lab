import type {INestApplication} from '@nestjs/common';
import {DocumentBuilder,SwaggerModule,type OpenAPIObject} from '@nestjs/swagger';

/** Metadata only. No Swagger UI routes, inline scripts, credential examples,
 *  or alternate HTTP listener. Requests still pass the local security policy. */
export function createApiDocument(app:INestApplication):OpenAPIObject{
 const config=new DocumentBuilder()
  .setTitle('Agent Control Center API')
  .setDescription('Local project, integration, planning and orchestration endpoints. All operations require a local bearer session; POST also requires an allowed Origin and application/json. Execution is gated by reviewed plans and existing authorization policies. Legacy lab endpoints are intentionally not described.')
  .setVersion('8.0-foundation')
  .addBearerAuth({type:'http',scheme:'bearer',description:'Local ACC session code; never include it in shared documentation.'},'localSession')
  .addSecurityRequirements('localSession')
  .build();
 const document=SwaggerModule.createDocument(app,config);
 // The raw HTTP boundary rejects unrecognized fields, including nested DTOs.
 for(const schema of Object.values(document.components?.schemas??{})){
  if(!('$ref' in schema)&&schema.type==='object')schema.additionalProperties=false;
 }
 return document;
}
