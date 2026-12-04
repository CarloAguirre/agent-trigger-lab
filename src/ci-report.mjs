// Only the dedicated lab workflow may supply these bounded, non-sensitive fields.
export const REPO = 'CarloAguirre/agent-trigger-lab';
export const WORKFLOW = '.github/workflows/probe-v5.yml';
export const WORKFLOW_NAME = 'Lab CI Probe v5';
export const validRunId = value => typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value);
export function normalizeReport(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.schema !== 1 || value.source !== 'github-actions' ||
      !validRunId(value.runId) || !validRunId(value.attempt) ||
      typeof value.sha !== 'string' || !/^[a-f0-9]{40}$/.test(value.sha) ||
      value.expected !== 200 || ![200,500].includes(value.actual) ||
      value.logVerified !== true ||
      value.conclusion !== (value.actual === 200 ? 'success' : 'failure')) {
    throw new Error('Invalid lab CI report');
  }
  return {schema:1,source:'github-actions',repository:REPO,workflow:WORKFLOW_NAME,
    runId:value.runId,attempt:value.attempt,sha:value.sha,conclusion:value.conclusion,
    status:value.actual===200?'PASS':'FAIL',expected:200,actual:value.actual,
    logVerified:true,url:'https://github.com/'+REPO+'/actions/runs/'+value.runId};
}
export function correlateRun(run, artifact, log, runId) {
  if (!validRunId(runId) || !run || String(run.id)!==runId ||
      run.event!=='workflow_dispatch' || run.head_branch!=='main' ||
      run.path!==WORKFLOW || run.status!=='completed' ||
      !['success','failure'].includes(run.conclusion) ||
      !Number.isSafeInteger(run.run_attempt) ||
      !artifact || artifact.runId!==runId ||
      artifact.attempt!==String(run.run_attempt) || artifact.sha!==run.head_sha) {
    throw new Error('Run and artifact do not match the dedicated lab workflow');
  }
  const marker='LAB-V5 expected=200 actual='+artifact.actual;
  if (typeof log!=='string' || !log.split(/\r?\n/).some(line=>line.trimEnd().endsWith(marker))) {
    throw new Error('Controlled assertion marker missing from workflow logs');
  }
  return normalizeReport({...artifact,conclusion:run.conclusion,logVerified:true});
}
