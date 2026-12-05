import {isSha,genericChanges} from '../../../../../../packages/contracts/src/project-policy.mjs';

type Dict=Record<string,unknown>;
function record(value:unknown):Dict{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Respuesta GitHub inesperada');
 return value as Dict;
}
function optionalRecord(value:unknown):Dict{
 return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Dict:{};
}
export interface RefEvidenceScope {base:string;workflowPath:string}
export interface CommitEvidenceScope {activityBase:string;paths:string[]}
export interface CiEvidenceScope {branch:string;workflowId:number}
export interface CiRunEvidence {id:unknown;status:unknown;conclusion:unknown}
export function verifyRefs(scope:RefEvidenceScope,rawBase:unknown,rawWork:unknown,rawWorkflow:unknown,expected?:string|null):string{
 const base=record(rawBase),work=record(rawWork),workflow=record(rawWorkflow);
 const head=optionalRecord(work.commit).sha;
 if(optionalRecord(base.commit).sha!==scope.base||!isSha(head)||workflow.path!==scope.workflowPath||workflow.state!=='active'||expected&&head!==expected)throw Error('Rama base, rama de trabajo o workflow cambió');
 return head;
}
export function verifyInitialRefs(scope:RefEvidenceScope,rawBase:unknown,rawWorkflow:unknown):void{
 const base=record(rawBase),workflow=record(rawWorkflow);
 if(optionalRecord(base.commit).sha!==scope.base||workflow.path!==scope.workflowPath||workflow.state!=='active')throw Error('Rama base o CI cambió');
}
export function verifyScopedCommit(scope:CommitEvidenceScope,head:string,rawCommit:unknown):void{
 const commit=record(rawCommit);
 if(commit.sha!==head||!Array.isArray(commit.parents)||commit.parents.length!==1||optionalRecord(commit.parents[0]).sha!==scope.activityBase||!Array.isArray(commit.files)||!commit.files.every(f=>f!==null&&typeof f==='object'&&!Array.isArray(f))||!genericChanges(scope.paths,commit.files))throw Error('Commit fuera del alcance revisado o padre incorrecto');
}
function matchesPush(scope:CiEvidenceScope,head:string,run:Dict):boolean{
 return run.head_sha===head&&run.head_branch===scope.branch&&run.workflow_id===scope.workflowId&&run.event==='push';
}
export function selectCiRun(scope:CiEvidenceScope,head:string,rawRuns:unknown,previousRunId?:string|null):CiRunEvidence|undefined{
 const runs=record(rawRuns).workflow_runs;
 if(runs!=null&&!Array.isArray(runs))throw Error('Respuesta GitHub inesperada');
 const matching=(runs??[]).map(record).filter(r=>matchesPush(scope,head,r));
 if(matching.length>1||matching.some(r=>r.run_attempt!==1)||previousRunId&&matching.length&&String(matching[0].id)!==previousRunId)throw Error('CI ambiguo o reejecutado; requiere revisión');
 const run=matching[0];
 return run?{id:run.id,status:run.status,conclusion:run.conclusion}:undefined;
}
export function verifyCiJobs(head:string,rawJobs:unknown):void{
 const response=record(rawJobs);
 if(!Array.isArray(response.jobs))throw Error('Evidencia CI incompleta');
 const jobs=response.jobs.map(record);
 const count=response.total_count;
 if((count!==undefined&&(typeof count!=='number'||!Number.isSafeInteger(count)||count<0||count>jobs.length))||!jobs.some(x=>x.head_sha===head&&x.conclusion==='success')||jobs.some(x=>x.head_sha!==head||x.conclusion!=='success'&&x.conclusion!=='skipped'))throw Error('Evidencia CI incompleta');
}
export function verifyRepairRun(scope:CiEvidenceScope,head:string,commit:string,rawRun:unknown):void{
 const run=record(rawRun);
 if(head!==commit||!matchesPush(scope,head,run)||run.run_attempt!==1||run.status!=='completed'||run.conclusion!=='failure')throw Error('CI no corresponde a un fallo confirmado y reparable');
}
