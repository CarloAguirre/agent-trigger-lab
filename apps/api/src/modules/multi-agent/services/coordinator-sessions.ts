import {isDeepStrictEqual} from 'node:util';
import {validMultiBinding,validMultiAuthorizedActivity,type AgentSlot,type MultiAgentBinding,type MultiAuthorizedActivity} from '@agent/contracts';
import type {createMultiMcpClient} from '../infrastructure/multi-mcp-client.js';
import type {CoordinatorSessions} from './coordinator.js';
type Client=ReturnType<typeof createMultiMcpClient>;
type AgentDefinition={binding:MultiAgentBinding;capabilities:AgentSlot['capabilities']};
function check(v:unknown,m:string):asserts v{if(!v)throw Error(m)}
/** API-side session port. Only a trusted runtime supervisor creates it, issues
 * the per-agent bootstrap and establishes real capability evidence.
 * No provider gains capabilities from its name or its own tool response.
 */
export function createCoordinatorSessionPort(client:Client,definitions:AgentDefinition[],maxConcurrent:1|2){
 const defs=structuredClone(definitions);
 check((maxConcurrent===1||maxConcurrent===2)&&defs.length===maxConcurrent&&new Set(defs.map(d=>d.binding.agentId)).size===defs.length&&defs.every(d=>validMultiBinding(d.binding)&&Object.keys(d.capabilities).length===6&&['readRepository','writeRepository','scopedContext','automaticContinuation','heartbeat','stopDispatch'].every(k=>typeof d.capabilities[k as keyof AgentSlot['capabilities']]==='boolean')),'Invalid agent definitions');
 const first=defs[0].binding;
 check(defs.every(d=>['projectId','executionId','proposalHash','repository'].every(k=>d.binding[k as keyof MultiAgentBinding]===first[k as keyof MultiAgentBinding])),'Agent execution mismatch');
 const ids=new Map<string,string>(),bound=new Set<string>();
 let issued=false,closed=false,stopPromise:Promise<void>|undefined;
 function stop(){
  closed=true;bound.clear();return stopPromise??=Promise.resolve().then(()=>client.stop());
 }
 async function issue(expiresAt:number){
  check(!issued&&!closed,'Agent launch already issued');issued=true;
  try{
   const launches=[];
   for(const d of defs){
    check(!closed,'Agent launch stopped');const r=await client.issue(d.binding,expiresAt);
    check(!closed&&!Array.from(ids.values()).includes(r.sessionId),'Agent session identity mismatch');ids.set(d.binding.agentId,r.sessionId);
    launches.push({agentId:d.binding.agentId,provider:d.binding.provider,sessionId:r.sessionId,bootstrap:r.bootstrap});
   }
   return launches;
  }catch(e){await stop().catch(()=>{});throw e}
 }
 async function refresh(){
  check(issued&&!closed&&ids.size===defs.length,'Agent launch unavailable');
  const remote=await client.status();
  check(!closed&&remote.length===defs.length&&new Set(remote.map(r=>r.sessionId)).size===remote.length,'Agent session inventory changed');
  const next=new Set<string>();
  for(const d of defs){
   const r=remote.find(x=>x.sessionId===ids.get(d.binding.agentId));
   check(r&&r.agentId===d.binding.agentId&&r.provider===d.binding.provider&&r.phase!=='REVOKED','Agent session revoked or changed');
   if(r.phase==='BOUND'&&r.panelReady)next.add(r.agentId);
   else check(!bound.has(r.agentId),'Agent session regressed');
  }
  bound.clear();for(const id of next)bound.add(id);
  return {allBound:bound.size===defs.length};
 }
 function slots():AgentSlot[]{
  return defs.map(d=>({id:d.binding.agentId,provider:d.binding.provider,state:!closed&&bound.has(d.binding.agentId)?'AVAILABLE':'UNAVAILABLE',capabilities:structuredClone(d.capabilities)}));
 }
 async function attach(agentId:string,context:MultiAuthorizedActivity){
  const id=ids.get(agentId),d=defs.find(x=>x.binding.agentId===agentId);
  check(!closed&&bound.has(agentId)&&id&&d&&validMultiAuthorizedActivity(context)&&isDeepStrictEqual(d.binding,Object.fromEntries(Object.keys(d.binding).map(k=>[k,context[k as keyof MultiAuthorizedActivity]]))),'Agent attachment unavailable');
  await client.attach(id,context);check(!closed,'Agent session stopped');
 }
 async function complete(agentId:string,leaseId:string){
  const id=ids.get(agentId);check(!closed&&bound.has(agentId)&&id,'Agent completion unavailable');
  await client.complete(id,leaseId);check(!closed,'Agent session stopped');
 }
 return {issue,refresh,slots,attach,complete,stop} satisfies CoordinatorSessions&{issue:typeof issue;refresh:typeof refresh};
}
