// Boundary for the historical JavaScript CI fixture module.
export const REPO:string;
export const WORKFLOW:string;
export const WORKFLOW_NAME:string;
export interface NormalizedReport {schema:1;source:'github-actions';repository:string;workflow:string;runId:string;attempt:string;sha:string;conclusion:'success'|'failure';status:'PASS'|'FAIL';expected:200;actual:200|500;logVerified:true;url:string}
export function validRunId(value:unknown):value is string;
export function normalizeReport(value:unknown):NormalizedReport;
export function correlateRun(run:unknown,artifact:unknown,log:unknown,runId:unknown):NormalizedReport;
