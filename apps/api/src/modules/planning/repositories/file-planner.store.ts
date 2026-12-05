import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import type {ProjectDetail,Integrations,PlanProposal,ScopedPlanProposal,PlanReview,PlannerState} from '@agent/contracts';
import {preparePlannerState,proposePlannerState,approvePlannerState,type PlannerStore,type PlannerOptions} from '../services/planner-state.js';
import {fail} from '../domain/plan-validation.js';
export function createPlanner(root:string,options:PlannerOptions={}):PlannerStore{
 const dir=join(root,'planner-v66');
 const path=(id:string)=>{if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))fail('ID inválido');return join(dir,id+'.json')};
 function get(id:string):PlannerState|null{try{return JSON.parse(readFileSync(path(id),'utf8')) as PlannerState}catch(e){if(e instanceof Error&&'code' in e&&e.code==='ENOENT')return null;throw e}}
 function save(id:string,value:PlannerState){mkdirSync(dir,{recursive:true,mode:0o700});const dest=path(id),tmp=dest+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(value,null,2),{mode:0o600,flag:'wx'});renameSync(tmp,dest);return value}
 async function prepare(project:ProjectDetail,config:Integrations){return save(project.id,await preparePlannerState(project,config,options))}
 function propose(project:ProjectDetail,config:Integrations,proposal:PlanProposal|ScopedPlanProposal){return save(project.id,proposePlannerState(get(project.id),project,config,proposal))}
 function approve(project:ProjectDetail,config:Integrations,data:PlanReview){return save(project.id,approvePlannerState(get(project.id),project,config,data))}
 return {get,prepare,propose,approve};
}
