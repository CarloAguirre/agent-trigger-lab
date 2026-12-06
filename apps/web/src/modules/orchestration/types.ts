import type {RunnerStatusResponse,RunnerActionResponse,ResolveHumanRequest,ReviewDependenciesRequest} from '@agent/contracts';
import type {RunnerViewState,SessionView} from './domain/runner-view';
export type RunnerCall=['status'|'start'|'stop'|'resume'|'repair',Record<string,never>?]|['resolve-human',ResolveHumanRequest]|['review-dependencies',ReviewDependenciesRequest];
export type RunnerResponse=Omit<RunnerActionResponse,'runner'>&{runner:RunnerViewState|null;session?:RunnerStatusResponse['session'];sessionInfo?:SessionView};
