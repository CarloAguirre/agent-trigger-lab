import {api} from '../../../shared/services/http-client';
import type {RunnerCall,RunnerResponse} from '../types';
export function callRunner(id:string,action:RunnerCall[0],data:NonNullable<RunnerCall[1]>={}):Promise<RunnerResponse>{
 const base='projects/'+id+'/runner';
 return action==='status'?api<RunnerResponse>(base):api<RunnerResponse>(base+'/'+action,data);
}
