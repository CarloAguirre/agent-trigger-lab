import {BadRequestException,Inject,Injectable} from '@nestjs/common';
import type {GithubConfigRequest,ChatConfigRequest,PstackConfigRequest,RepositoryOptionsRequest,Integrations,Health,RepositoryList,RepositoryOptions} from '@agent/contracts';
import {INTEGRATION_STORE,PROJECT_ACCESS,type IntegrationStorePort,type ProjectAccessPort} from './integration-store.port.js';

@Injectable()
export class IntegrationsService {
 constructor(
  @Inject(INTEGRATION_STORE) private readonly store:IntegrationStorePort,
  @Inject(PROJECT_ACCESS) private readonly projects:ProjectAccessPort,
 ){}

 private async forProject<T>(id:string,operation:()=>T|Promise<T>):Promise<T>{
  try{await this.projects.assertExists(id);}
  catch{throw new BadRequestException({error:'Invalid request or local state unavailable'});}
  try{return await operation();}
  catch(error:unknown){
   const message=error instanceof Error
    ? ('code' in error && error.code ? 'No se pudo consultar GitHub CLI o guardar configuración local. Comprueba gh auth status.' : error.message.slice(0,200))
    : 'Solicitud inválida';
   throw new BadRequestException({error:message});
  }
 }

 get(id:string):Promise<Integrations>{return this.forProject(id,()=>this.store.get(id));}
 repositories(id:string):Promise<RepositoryList>{return this.forProject(id,()=>this.store.repositories());}
 health(id:string):Promise<Health>{return this.forProject(id,()=>this.store.health());}
 options(id:string,data:RepositoryOptionsRequest):Promise<RepositoryOptions>{return this.forProject(id,()=>this.store.options(data.repository));}
 configureGithub(id:string,data:GithubConfigRequest):Promise<Integrations>{return this.forProject(id,()=>this.store.configureGithub(id,data));}
 configureChat(id:string,data:ChatConfigRequest):Promise<Integrations>{return this.forProject(id,()=>this.store.configureChat(id,data));}
 configurePstack(id:string,data:PstackConfigRequest):Promise<Integrations>{return this.forProject(id,()=>this.store.configurePstack(id,data));}
}
