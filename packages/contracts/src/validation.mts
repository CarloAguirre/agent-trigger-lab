import type { ProjectImportRequest } from './dtos/projects.mjs';
import type { GithubConfigRequest, ChatConfigRequest, PstackConfigRequest } from './dtos/integrations.mjs';
import { ProjectImportConstraints } from './constraints/project-import.mjs';

export const PORTS=Object.freeze({web:5173,api:3000,mcp:8787,emitter:8788} as const);
export const WEB_ORIGIN='http://127.0.0.1:'+PORTS.web;
export const API_ORIGIN='http://127.0.0.1:'+PORTS.api;
const exact=(o:unknown,keys:readonly string[]):o is Record<string,unknown>=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export const isProjectImportRequest=(o:unknown):o is ProjectImportRequest=>exact(o,['name','filename','base64'])&&typeof o.name==='string'&&!!o.name.trim()&&o.name.length<=ProjectImportConstraints.name.maxLength&&typeof o.filename==='string'&&o.filename.length<=ProjectImportConstraints.filename.maxLength&&o.filename.toLowerCase().endsWith('.xlsx')&&!/[\\/]/.test(o.filename)&&typeof o.base64==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(o.base64);
export const isGithubConfigRequest=(o:unknown):o is GithubConfigRequest=>exact(o,['repository','branch','workflowId'])&&typeof o.repository==='string'&&typeof o.branch==='string'&&typeof o.workflowId==='number'&&Number.isSafeInteger(o.workflowId)&&o.workflowId>0;
export const isChatConfigRequest=(o:unknown):o is ChatConfigRequest=>exact(o,['url'])&&typeof o.url==='string';
export const isPstackConfigRequest=(o:unknown):o is PstackConfigRequest=>exact(o,['repository','ref'])&&typeof o.repository==='string'&&typeof o.ref==='string';
