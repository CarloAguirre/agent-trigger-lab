import test from 'node:test';
import assert from 'node:assert/strict';
import { ActivityScope, ExecutionMode, PlanningPhase, ProjectImportConstraints, isProjectImportRequest, isGithubConfigRequest } from '@agent/contracts';

test('typed shared contracts retain legacy values and validate untrusted input', () => {
  assert.deepEqual(Object.values(ActivityScope), ['DEVELOPMENT', 'EXTERNAL']);
  assert.deepEqual(Object.values(ExecutionMode), ['AGENT', 'MIXED', 'HUMAN', 'EXTERNAL']);
  assert.deepEqual(Object.values(PlanningPhase), ['CONTEXT_READY', 'AWAITING_REVIEW', 'PLAN_REVIEWED']);
  const input = {name:'a'.repeat(ProjectImportConstraints.name.maxLength), filename:'demo.xlsx', base64:'eA=='};
  assert.equal(isProjectImportRequest(input), true);
  for (const invalid of [null, [], {...input, name: input.name+'a'}, {...input, name:' '}, {...input, extra:true}, {...input, filename:'../demo.xlsx'}, {...input, base64:'not base64'}]) {
    assert.equal(isProjectImportRequest(invalid), false);
  }
  assert.equal(isGithubConfigRequest({repository:'a/b', branch:'main', workflowId:1}), true);
  for (const workflowId of ['1', 0, -1, 1.5, NaN, Infinity]) {
    assert.equal(isGithubConfigRequest({repository:'a/b', branch:'main', workflowId}), false);
  }
});
