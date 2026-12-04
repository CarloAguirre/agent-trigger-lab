export const PORTS:Readonly<{web:5173;api:3000;mcp:8787;emitter:8788}>;
export const WEB_ORIGIN:string;
export const API_ORIGIN:string;
export interface ProjectImportRequest {name:string;filename:string;base64:string}
export interface GithubConfigRequest {repository:string;branch:string;workflowId:number}
export interface ChatConfigRequest {url:string}
export interface PstackConfigRequest {repository:string;ref:string}
export interface RepositoryOptionsRequest {repository:string}
export interface ApiError {error:string}
export interface ProjectSource {filename:string;sha256:string;sheet:string;headerRow:number}
export interface Activity {id:string;row:number;wbs:string;stage:string;phase:string;module:string;submodule:string;title:string;source:string;role:string;team:string;hours:number;roleHours:number;description:string;scope:'DEVELOPMENT'|'EXTERNAL';status:'IMPORTED'}
export interface Stage {code:string;title:string;start:number|null;end:number|null;deliverable:string}
export interface ProjectSummary {id:string;name:string;status:'IMPORTED';createdAt:string;source:ProjectSource;metrics:{activities:number;development:number;external:number;hours:number;developmentHours:number;weeks:number;teams:{team:string;count:number;hours:number}[]}}
export interface ProjectDetail extends Omit<ProjectSummary,'metrics'> {activities:Activity[];stages:Stage[];assumptions:{type:string;source:string;condition:string}[];weekly:{week:string;development:number;phases:string}[];warnings:string[];headerRow:number}
export interface GithubPermissions {pull:boolean;push:boolean;admin:boolean}
export interface Workflow {id:number;name:string;path:string}
export interface GithubConfig extends Omit<GithubConfigRequest,'workflowId'> {baseSha:string;branchProtected:boolean;workflow:Workflow;permissions:GithubPermissions;login:string;checkedAt:string}
export interface Integrations {github?:GithubConfig;chat?:ChatConfigRequest&{configuredAt:string};pstack?:PstackConfigRequest&{configuredAt:string}}
export interface Health {mcpLocal:boolean;tunnelUrl:string|null;chatCommunication:'NOT_VERIFIED';checkedAt:string}
export interface RepositoryList {user:{login:string};repositories:{name:string;private:boolean;archived:boolean;defaultBranch:string;permissions:GithubPermissions}[];limit:number}
export interface RepositoryOptions {repository:string;defaultBranch:string;permissions:GithubPermissions;branches:{name:string;sha:string;protected:boolean}[];workflows:Workflow[];limit:number}
export type ApiRequest=ProjectImportRequest|GithubConfigRequest|ChatConfigRequest|PstackConfigRequest|RepositoryOptionsRequest|PlanProposal|PlanReview|Record<string,never>;
export function isProjectImportRequest(o:unknown):o is ProjectImportRequest;
export function isGithubConfigRequest(o:unknown):o is GithubConfigRequest;
export function isChatConfigRequest(o:unknown):o is ChatConfigRequest;
export function isPstackConfigRequest(o:unknown):o is PstackConfigRequest;

export type PlanMode='AGENT'|'MIXED'|'HUMAN'|'EXTERNAL';
export interface PlannedActivity {id:string;mode:PlanMode;objective:string;dependencies:string[];acceptance:string[];validation:string;blockers:string[];principles:string[]}
export interface PlanProposal {contextHash:string;activities:PlannedActivity[]}
export interface PlanReview {proposalHash:string}
export type PlannerPhase='CONTEXT_READY'|'AWAITING_REVIEW'|'PLAN_REVIEWED';
