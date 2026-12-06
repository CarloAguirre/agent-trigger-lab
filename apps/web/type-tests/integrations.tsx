// Compile-only checks; never an application entrypoint.
import type {ProjectDetail,RepositoryOptions,GithubConfig,RunnerState,GithubConfigRequest} from '@agent/contracts';
import type {ProjectPlanner} from '../src/Planner';
import Integrations from '../src/Integrations';
import {defaultGithubSelection,githubSelectionRequest,runnerCommitLabel} from '../src/integration-view';
export function integrationTypes(project:ProjectDetail,planner:ProjectPlanner,options:RepositoryOptions,config:GithubConfig,runner:RunnerState){
 const selection=defaultGithubSelection(options,config);
 const request:GithubConfigRequest|null=githubSelectionRequest(options,selection.branch,selection.workflow);
 const commit:string=runnerCommitLabel(runner);
 // @ts-expect-error workflow control values are strings until request construction
 githubSelectionRequest(options,'main',123);
 // @ts-expect-error planner is required
 const missing=<Integrations project={project}/>;
 // @ts-expect-error runner must be a durable runner state, not a ticket
 const invalid=<Integrations project={project} planner={planner} runner="ticket"/>;
 return <Integrations project={project} planner={planner} runner={runner}/>;
}
