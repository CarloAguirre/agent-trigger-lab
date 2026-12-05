export interface GithubConfigRequest {repository:string;branch:string;workflowId:number}
export interface ChatConfigRequest {url:string}
export interface PstackConfigRequest {repository:string;ref:string}
export interface RepositoryOptionsRequest {repository:string}
export interface GithubPermissions {pull:boolean;push:boolean;admin:boolean}
export interface Workflow {id:number;name:string;path:string}
export interface GithubConfig extends Omit<GithubConfigRequest,'workflowId'> {baseSha:string;branchProtected:boolean;workflow:Workflow;permissions:GithubPermissions;login:string;checkedAt:string}
export interface Integrations {github?:GithubConfig;chat?:ChatConfigRequest&{configuredAt:string};pstack?:PstackConfigRequest&{configuredAt:string}}
export interface Health {mcpLocal:boolean;tunnelUrl:string|null;chatCommunication:'NOT_VERIFIED';checkedAt:string}
export interface RepositoryList {user:{login:string};repositories:{name:string;private:boolean;archived:boolean;defaultBranch:string;permissions:GithubPermissions}[];limit:number}
export interface RepositoryOptions {repository:string;defaultBranch:string;permissions:GithubPermissions;branches:{name:string;sha:string;protected:boolean}[];workflows:Workflow[];limit:number}
