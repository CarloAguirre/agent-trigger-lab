import type {GithubConfigRequest,ChatConfigRequest,PstackConfigRequest,Integrations,Health,RepositoryList,RepositoryOptions} from '@agent/contracts';

export interface IntegrationOptions {
 gh?:(args:string[])=>unknown|Promise<unknown>;
 fetchLocal?:typeof fetch;
}
export interface IntegrationStore {
 get(id:string):Integrations;
 identity():Promise<{login:string}>;
 repositories():Promise<RepositoryList>;
 options(repository:string):Promise<RepositoryOptions>;
 configureGithub(id:string,data:GithubConfigRequest):Promise<Integrations>;
 configureChat(id:string,data:ChatConfigRequest):Integrations;
 configurePstack(id:string,data:PstackConfigRequest):Integrations;
 health():Promise<Health>;
}
export function createIntegrations(root:string,options?:IntegrationOptions):IntegrationStore;
export function chatUrl(raw:string):string;
