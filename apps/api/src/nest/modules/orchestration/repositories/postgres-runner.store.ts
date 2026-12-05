import {Injectable} from '@nestjs/common';
import {isDeepStrictEqual} from 'node:util';
import type {RunnerState} from '@agent/contracts';
import type {AsyncRunnerStore,RunnerFence} from '../../../../runner-ports.mjs';
import {CurrentExecutionStateRepository} from './current-execution-state.repository.js';
import {CurrentProjectStateRepository} from '../../projects/repositories/current-project-state.repository.js';
import {PostgresProjectStore} from '../../projects/repositories/postgres-project.store.js';

@Injectable()
export class PostgresRunnerStore implements AsyncRunnerStore{
 constructor(private readonly executions:CurrentExecutionStateRepository,private readonly current:CurrentProjectStateRepository,private readonly projects:PostgresProjectStore){}
 async read(id:string){try{return (await this.executions.get(id,2))?.state??null;}catch{throw Error('Persistencia de ejecución no disponible');}}
 async loadContext(id:string){
  const project=await this.projects.get(id),state=await this.current.get(id);
  return {project,config:state.integrations,plan:state.planner,...(state.planRevisionHash?{fence:{version:state.version,revisionHash:state.planRevisionHash}}:{})};
 }
 async write(previous:RunnerState|null,next:RunnerState,fence?:RunnerFence){
  try{
   if(next.schema!==2)throw Error('Invalid engine');
   const current=await this.executions.get(next.projectId,2);
   if(!isDeepStrictEqual(current?.state??null,previous))throw Error('Execution state changed');
   const revision=current?.revisionHash??fence?.revisionHash;
   if(!revision||fence&&fence.revisionHash!==revision)throw Error('Execution plan revision changed');
   return (await this.executions.append(revision,next,current?.version??null,fence?.version)).state;
  }catch{throw Error('Persistencia de ejecución rechazada; revisa el estado antes de continuar');}
 }
}
