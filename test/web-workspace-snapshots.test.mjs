import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceSnapshots} from '../apps/web/src/modules/workspace/domain/snapshots.ts';
test('Workspace snapshots retain only details bound to the same project, proposal and repository',()=>{
 const store=createWorkspaceSnapshots();
 const view={projectId:'a',proposalHash:'b',repository:'owner/repo'};
 const detail={...view,schema:1,activities:[{id:'row1'}]};
 assert.equal(store.update(view,detail).snapshot,detail);
 assert.equal(store.update(view).snapshot,detail);
 assert.equal(store.update(view,{...detail,repository:'other/repo'}).snapshot,detail);
 for(const field of ['projectId','proposalHash','repository']){
  const s=createWorkspaceSnapshots();s.update(view,detail);
  assert.equal(s.update({...view,[field]:'changed'},detail).snapshot,null);
 }
});
