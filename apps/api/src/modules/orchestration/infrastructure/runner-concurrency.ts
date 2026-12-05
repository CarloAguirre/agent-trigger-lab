import {AsyncLocalStorage} from 'node:async_hooks';
import type {RunnerFence} from '../ports/runner-ports.js';
export interface RunnerOperation {id:string;generation:number;fence?:RunnerFence}
// Each engine owns a separate coordinator. Only durable local writes are queued;
// remote calls must not be held inside this queue. Invalidating a generation
// is synchronous so a late remote response cannot authorize another operation.
export function createRunnerConcurrency(isClosed:()=>boolean){
 const generations=new Map<string,number>();
 const queues=new Map<string,Promise<void>>();
 const operation=new AsyncLocalStorage<RunnerOperation>();
 const generation=(id:string)=>generations.get(id)||0;
 const invalidate=(id:string)=>{generations.set(id,generation(id)+1)};
 const allowed=(id:string)=>{
  const op=operation.getStore();
  return !isClosed()&&op?.id===id&&op.generation===generation(id);
 };
 function requireAllowed(id:string){if(!allowed(id))throw Error('Operación detenida')}
 function serialize<T>(id:string,fn:()=>T|Promise<T>):Promise<T>{
  const pending=(queues.get(id)||Promise.resolve()).then(fn);
  const tail=pending.then(()=>{},()=>{});
  queues.set(id,tail);
  void tail.then(()=>{if(queues.get(id)===tail)queues.delete(id)});
  return pending;
 }
 return {operation,generation,invalidate,allowed,requireAllowed,serialize,queuedIds:()=>queues.keys()};
}
