// A connector receives a bounded job, never arbitrary commands.
export const localCdSteps=['fetch','checkout','install','build','test'] as const;
export type LocalCdStepName=typeof localCdSteps[number];
export interface LocalCdStep {name:LocalCdStepName;exitCode:number;durationMs:number}
export interface LocalCdCandidate {projectId:string;executionId:string;proposalHash:string;activityId:string;repository:string;branch:string;commit:string;runId:string;expiresAt:number}
export interface LocalCdJob extends LocalCdCandidate {jobId:string;profile:'npm-build-test'}
export interface LocalCdReport {jobId:string;commit:string;steps:LocalCdStep[];status:'PASS'|'FAIL'}
export interface LocalCdEvidence extends LocalCdReport {runId:string;profile:'npm-build-test';at:string}
export type LocalCdGateResult={phase:'PENDING'}|{phase:'PASS'|'FAIL';evidence:LocalCdEvidence}|{phase:'UNAVAILABLE'};
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uuid=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export function validLocalCdReport(v:unknown):v is LocalCdReport{
 if(!exact(v,['jobId','commit','steps','status'])||!uuid(v.jobId)||typeof v.commit!=='string'||!/^[a-f0-9]{40}$/.test(v.commit)||!Array.isArray(v.steps)||!v.steps.length||v.steps.length>localCdSteps.length||!(v.status==='PASS'||v.status==='FAIL'))return false;
 const steps:unknown[]=v.steps;
 if(!steps.every((s,i)=>exact(s,['name','exitCode','durationMs'])&&s.name===localCdSteps[i]&&typeof s.exitCode==='number'&&Number.isSafeInteger(s.exitCode)&&s.exitCode>=0&&s.exitCode<=255&&typeof s.durationMs==='number'&&Number.isSafeInteger(s.durationMs)&&s.durationMs>=0&&s.durationMs<=600000))return false;
 const typed=steps as LocalCdStep[];
 return typed.slice(0,-1).every(s=>s.exitCode===0)&&(v.status==='PASS'?typed.length===localCdSteps.length&&typed.at(-1)?.exitCode===0:typed.at(-1)?.exitCode!==0);
}
export function validLocalCdEvidence(v:unknown):v is LocalCdEvidence{
 if(!exact(v,['jobId','commit','steps','status','runId','profile','at'])||typeof v.runId!=='string'||!/^\d+$/.test(v.runId)||v.profile!=='npm-build-test'||typeof v.at!=='string'||!Number.isFinite(Date.parse(v.at)))return false;
 const {jobId,commit,steps,status}=v;
 return validLocalCdReport({jobId,commit,steps,status});
}

/** Exact allowed CD refs. Candidate refs are issued only by the v9 coordinator. */
export function isLocalCdBranch(projectId:string,branch:unknown,allowCombined=false):boolean{
 return uuid(projectId)&&typeof branch==='string'&&(branch==='experiment/project-'+projectId||allowCombined&&(branch==='experiment/integration-'+projectId||branch.startsWith('experiment/candidate-'+projectId+'/')&&/^[a-f0-9]{64}$/.test(branch.slice(('experiment/candidate-'+projectId+'/').length))));
}
