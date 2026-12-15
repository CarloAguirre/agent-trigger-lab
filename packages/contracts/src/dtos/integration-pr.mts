import {isSha} from '../policies/project-policy.mjs';
export interface IntegrationPrEvidence {number:number;head:string;base:string;createdAt:number;draft:true}
export function validIntegrationPrEvidence(v:unknown):v is IntegrationPrEvidence{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const p=v as Record<string,unknown>;return Object.keys(p).length===5&&['number','head','base','createdAt','draft'].every(k=>Object.hasOwn(p,k))&&typeof p.number==='number'&&Number.isSafeInteger(p.number)&&p.number>0&&isSha(p.head)&&isSha(p.base)&&p.head!==p.base&&typeof p.createdAt==='number'&&Number.isSafeInteger(p.createdAt)&&p.createdAt>0&&p.draft===true;
}
