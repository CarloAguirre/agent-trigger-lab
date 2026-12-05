import type {GeneralRunnerEngine,RunnerOptions,GeneralRunnerOptions,AsyncRunnerStore} from './runner-ports.mjs';
export function createFileRunnerStore(root:string):AsyncRunnerStore;
export function createProjectRunner(root:string,options:RunnerOptions|GeneralRunnerOptions):GeneralRunnerEngine;
