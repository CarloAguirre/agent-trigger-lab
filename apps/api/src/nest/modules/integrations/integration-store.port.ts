import type {GithubConfigRequest,ChatConfigRequest,PstackConfigRequest,Integrations,Health,RepositoryList,RepositoryOptions} from '@agent/contracts';

export const INTEGRATION_STORE=Symbol('INTEGRATION_STORE');
export interface IntegrationStorePort {
 get(id:string):Promise<Integrations>;
 repositories():Promise<RepositoryList>;
 options(repository:string):Promise<RepositoryOptions>;
 configureGithub(id:string,data:GithubConfigRequest):Promise<Integrations>;
 configureChat(id:string,data:ChatConfigRequest):Promise<Integrations>;
 configurePstack(id:string,data:PstackConfigRequest):Promise<Integrations>;
 health():Promise<Health>;
}
export const PROJECT_ACCESS=Symbol('PROJECT_ACCESS');
export interface ProjectAccessPort { assertExists(id:string):void|Promise<void>; }
