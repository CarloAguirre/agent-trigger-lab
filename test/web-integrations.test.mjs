import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultGithubSelection,githubSelectionRequest,runnerCommitLabel} from '../apps/web/src/integration-view.ts';
const options={repository:'Example/repo',defaultBranch:'main',branches:[{name:'dev'},{name:'main'}],workflows:[{id:12},{id:34}]};
test('GitHub integration preserves reviewed choices and refuses missing or unavailable selections',()=>{
 assert.deepEqual(defaultGithubSelection(options),{branch:'main',workflow:'12'});
 assert.deepEqual(defaultGithubSelection(options,{branch:'dev',workflow:{id:34}}),{branch:'dev',workflow:'34'});
 assert.deepEqual(defaultGithubSelection(options,{branch:'removed',workflow:{id:99}}),{branch:'main',workflow:'12'});
 assert.deepEqual(defaultGithubSelection({...options,defaultBranch:'missing'}),{branch:'dev',workflow:'12'});
 assert.deepEqual(defaultGithubSelection({...options,branches:[],workflows:[]}),{branch:'',workflow:''});
 assert.deepEqual(githubSelectionRequest(options,'dev','34'),{repository:'Example/repo',branch:'dev',workflowId:34});
 for(const id of ['','0','99','1.5','NaN','Infinity'])assert.equal(githubSelectionRequest(options,'dev',id),null);
 assert.equal(githubSelectionRequest(options,'missing','12'),null);
 assert.equal(githubSelectionRequest(null,'main','12'),null);
});
test('Typed integration display keeps observed commit precedence without treating malformed fields as strings',()=>{
 const runner={base:'a'.repeat(40),lastCommit:'b'.repeat(40),commit:'c'.repeat(40)};
 assert.equal(runnerCommitLabel(runner),'ccccccc');
 assert.equal(runnerCommitLabel({...runner,commit:null}),'bbbbbbb');
 assert.equal(runnerCommitLabel({...runner,commit:{},lastCommit:false}),'aaaaaaa');
 assert.equal(runnerCommitLabel({}), '');
 const read=name=>readFileSync(new URL('../apps/web/src/'+name,import.meta.url),'utf8');
 assert.match(read('Integrations.jsx'),/export \{default\} from '\.\/Integrations\.tsx'/);
 assert.match(read('modules/projects/pages/ProjectDetail.tsx'),/import \{Integrations\} from '\.\.\/\.\.\/integrations'/);
 assert.match(read('modules/integrations/components/Integrations.tsx'),/No verificado desde este panel/);
 assert.match(read('modules/integrations/components/Integrations.tsx'),/Google Drive/);
});
