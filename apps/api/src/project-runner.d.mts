import type {GeneralRunnerEngine,RunnerOptions,GeneralRunnerOptions,AsyncRunnerStore} from './runner-ports.mjs';
export function createFileRunnerStore(root:string,engine?:1|2):AsyncRunnerStore;
export function createProjectRunner(root:string,options:RunnerOptions|GeneralRunnerOptions):GeneralRunnerEngine;
