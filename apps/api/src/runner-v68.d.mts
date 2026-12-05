import type {RunnerOptions,GeneralRunnerOptions,LegacyRunnerEngine} from './runner-ports.mjs';
export function createRunner(root:string,options:RunnerOptions|GeneralRunnerOptions):LegacyRunnerEngine;
