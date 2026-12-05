import type {Integrations,GithubConfigRequest,ChatConfigRequest,PstackConfigRequest} from '@agent/contracts';
import {createIntegrationOperations,type IntegrationOptions} from '../services/integration-operations.js';
import type {IntegrationStorePort} from '../integration-store.port.js';
import {CurrentProjectStateRepository} from '../../projects/repositories/current-project-state.repository.js';

// Shared GitHub discovery and input validation, no filesystem adapter.
export class PostgresIntegrationStore implements IntegrationStorePort {
 private readonly ops:ReturnType<typeof createIntegrationOperations>;
 constructor(private readonly current:CurrentProjectStateRepository,options?:IntegrationOptions){this.ops=createIntegrationOperations(options);}
 async get(id:string){return (await this.current.get(id)).integrations;}
 repositories(){return this.ops.repositories();}
 options(repository:string){return this.ops.options(repository);}
 health(){return this.ops.health();}
 private async configure<K extends keyof Integrations>(id:string,key:K,resolve:()=>Promise<NonNullable<Integrations[K]>>|NonNullable<Integrations[K]>){
  const state=await this.current.get(id);
  const value=await resolve();
  return (await this.current.updateIntegrations(id,state.version,{...state.integrations,[key]:value})).integrations;
 }
 configureGithub(id:string,data:GithubConfigRequest){return this.configure(id,'github',()=>this.ops.resolveGithub(data));}
 configureChat(id:string,data:ChatConfigRequest){return this.configure(id,'chat',()=>this.ops.resolveChat(data));}
 configurePstack(id:string,data:PstackConfigRequest){return this.configure(id,'pstack',()=>this.ops.resolvePstack(data));}
}
