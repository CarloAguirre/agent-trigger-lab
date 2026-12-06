import type {GithubConfig,GithubConfigRequest,RepositoryOptions,RunnerState} from '@agent/contracts';

export function defaultGithubSelection(options:RepositoryOptions,config?:GithubConfig):{branch:string;workflow:string}{
 const branch=options.branches.find(b=>b.name===config?.branch)?.name
  ??options.branches.find(b=>b.name===options.defaultBranch)?.name
  ??options.branches[0]?.name??'';
 const workflow=String(options.workflows.find(w=>w.id===config?.workflow?.id)?.id||options.workflows[0]?.id||'');
 return {branch,workflow};
}

// Presentation-level check only. The backend still verifies the selected
// repository, branch, workflow and permissions against GitHub.
export function githubSelectionRequest(options:RepositoryOptions|null,branch:string,workflow:string):GithubConfigRequest|null{
 if(!options||!options.branches.some(b=>b.name===branch))return null;
 const workflowId=Number(workflow);
 if(!Number.isSafeInteger(workflowId)||workflowId<=0||!options.workflows.some(w=>w.id===workflowId))return null;
 return {repository:options.repository,branch,workflowId};
}

export function runnerCommitLabel(runner:RunnerState):string{
 const value=[runner.commit,runner.lastCommit,runner.base].find(v=>typeof v==='string'&&v.length>0);
 return typeof value==='string'?value.slice(0,7):'';
}
