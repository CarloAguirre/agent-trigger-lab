import {validPaths,type MultiScheduleInput,type MultiScheduleResult,type MultiActivityRecord,type AgentCapabilities,type MultiWaiting,type MultiAssignment} from '@agent/contracts';

const held=new Set(['RESERVED','DEVELOPING','PR_OPEN','VERIFYING','INTEGRATING','RECONCILING']);
const done=new Set(['INTEGRATED','HUMAN_ACCEPTED']);
const phases=new Set([...held,...done,'PENDING','BLOCKED','CANCELLED']);
const fail=(message:string):never=>{throw Error(message)};
function key(path:string){return path.normalize('NFC').toLowerCase()}
// Conservative across Windows and Linux: file/dir and case collisions are exclusive.
export function scopesConflict(a:readonly string[],b:readonly string[]):boolean{
 return a.some(x=>b.some(y=>{const p=key(x),q=key(y);return p===q||p.startsWith(q+'/')||q.startsWith(p+'/')}));
}
export function eligibleAgent(c:AgentCapabilities):boolean{
 return c.readRepository===true&&c.writeRepository===true&&c.scopedContext===true&&c.automaticContinuation===true&&c.heartbeat===true&&c.stopDispatch===true;
}
export function scheduleMultiAgent(input:MultiScheduleInput):MultiScheduleResult{
 const {activities,order,records,agents,maxConcurrent}=input;
 if(maxConcurrent!==1&&maxConcurrent!==2)fail('Unsupported concurrency');
 const plans=new Map(activities.map(a=>[a.id,a]));
 const positions=new Map(order.map((id,i)=>[id,i]));
 const states=new Map(records.map(r=>[r.activityId,r]));
 const slots=new Map(agents.map(a=>[a.id,a]));
 if(plans.size!==activities.length||positions.size!==order.length||order.length!==activities.length||states.size!==records.length||slots.size!==agents.length)fail('Duplicate or incomplete identities');
 for(const id of order)if(!plans.has(id))fail('Unknown order identity');
 for(const a of activities){
  if(!a.id||!positions.has(a.id)||new Set(a.dependencies).size!==a.dependencies.length||a.dependencies.some(d=>!positions.has(d)||positions.get(d)!>=positions.get(a.id)!))fail('Invalid topological order');
  if(a.mode==='AGENT'){
   if(!validPaths(a.paths)||a.paths.some((p,i)=>scopesConflict([p],a.paths.slice(0,i))))fail('Invalid or colliding activity paths');
  }else if(!['HUMAN','EXTERNAL','MIXED'].includes(a.mode)||a.paths.length)fail('Invalid human scope');
 }
 const reservations:{id:string;agentId:string;paths:string[]}[]=[];
 for(const r of records){
  const a=plans.get(r.activityId);if(!a||!phases.has(r.phase))fail('Unknown record');
  if(r.phase==='INTEGRATED'&&a!.mode!=='AGENT'||r.phase==='HUMAN_ACCEPTED'&&a!.mode==='AGENT')fail('Acceptance mode mismatch');
  if(held.has(r.phase)){
   if(a!.mode!=='AGENT'||!r.agentId||!slots.has(r.agentId))fail('Invalid active reservation');
   if(reservations.some(h=>h.agentId===r.agentId||scopesConflict(h.paths,a!.paths)))fail('Overlapping active reservations');
   reservations.push({id:r.activityId,agentId:r.agentId!,paths:a!.paths});
  }
 }
 if(reservations.length>maxConcurrent)fail('Active capacity exceeded');
 const complete=(id:string)=>done.has(states.get(id)?.phase??'PENDING');
 for(const r of records)if((done.has(r.phase)||held.has(r.phase))&&plans.get(r.activityId)!.dependencies.some(d=>!complete(d)))fail('Record violates dependencies');
 const assignments:MultiAssignment[]=[],waiting:MultiWaiting[]=[];
 const wait=(activityId:string,reason:MultiWaiting['reason'],relatedIds:string[]=[])=>waiting.push({activityId,reason,relatedIds});
 const occupied=new Set(reservations.map(r=>r.agentId));
 const available=agents.filter(a=>a.state==='AVAILABLE'&&eligibleAgent(a.capabilities)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 // Ambiguous delivery is a global dispatch fence, even for independent work.
 const uncertain=records.filter(r=>r.phase==='RECONCILING').map(r=>r.activityId);
 for(const id of order){
  const a=plans.get(id)!,r:MultiActivityRecord|undefined=states.get(id);
  if(complete(id)||held.has(r?.phase??'PENDING'))continue;
  if(uncertain.length){wait(id,'RECONCILIATION',uncertain);continue}
  if(r?.phase==='CANCELLED'){wait(id,'CANCELLED');continue}
  const missing=a.dependencies.filter(d=>!complete(d));if(missing.length){wait(id,'DEPENDENCIES',missing);continue}
  if(a.blockers.length||r?.phase==='BLOCKED'){wait(id,'BLOCKER');continue}
  if(a.mode!=='AGENT'){wait(id,'HUMAN');continue}
  const conflicts=reservations.filter(h=>scopesConflict(h.paths,a.paths)).map(h=>h.id);
  if(conflicts.length){wait(id,'PATH_CONFLICT',conflicts);continue}
  if(reservations.length>=maxConcurrent){wait(id,'CAPACITY');continue}
  const agent=available.find(x=>!occupied.has(x.id));if(!agent){wait(id,'NO_AGENT');continue}
  assignments.push({activityId:id,agentId:agent.id,paths:[...a.paths]});
  occupied.add(agent.id);reservations.push({id,agentId:agent.id,paths:a.paths});
 }
 return {assignments,waiting,activeCount:reservations.length,completed:activities.every(a=>complete(a.id))};
}
