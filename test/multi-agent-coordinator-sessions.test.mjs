import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createCoordinatorSessionPort} from '../apps/api/dist/modules/multi-agent/services/coordinator-sessions.js';
const projectId=randomUUID(),executionId=randomUUID(),proposalHash='a'.repeat(64),repository='Example/sandbox';
const caps={readRepository:true,writeRepository:true,scopedContext:true,automaticContinuation:true,heartbeat:true,stopDispatch:true};
const definitions=['a','b'].map(agentId=>({binding:{projectId,executionId,proposalHash,repository,agentId,provider:agentId==='a'?'chatgpt':'claude'},capabilities:caps}));
function context(b,id){
 return {...b,lease:{leaseId:randomUUID(),activityId:id,agentId:b.agentId,attempt:1,baseSha:'b'.repeat(40),branch:'experiment/activity-'+projectId+'/'+createHash('sha256').update(id).digest('hex')+'/1',expiresAt:20000},activity:{id,mode:'AGENT',paths:['src/'+id+'.ts'],objective:id,dependencies:[],blockers:[],validation:'CI',acceptance:['CI'],principles:['prove-it-works']}};
}
test('Supervisor issues exactly two grants, observes bound sessions and cannot attach another agent context',async()=>{
 const remote=[],attached=[],completed=[];let stopped=0;
 const client={issue:async b=>{const sessionId=randomUUID();remote.push({sessionId,agentId:b.agentId,provider:b.provider,phase:'ISSUED',activityId:null,panelReady:false});return {sessionId,bootstrap:'c'.repeat(64)}},status:async()=>structuredClone(remote),attach:async(...v)=>attached.push(v),complete:async(...v)=>completed.push(v),stop:async()=>{stopped++}};
 const port=createCoordinatorSessionPort(client,definitions,2),launches=await port.issue(60000);
 assert.equal(launches.length,2);assert.equal((await port.refresh()).allBound,false);assert.ok(port.slots().every(s=>s.state==='UNAVAILABLE'));
 remote[0].phase='BOUND';assert.equal((await port.refresh()).allBound,false);assert.equal(port.slots()[0].state,'UNAVAILABLE');remote[0].panelReady=true;assert.equal((await port.refresh()).allBound,false);assert.equal(port.slots()[0].state,'AVAILABLE');
 remote[1].phase='BOUND';remote[1].panelReady=true;assert.equal((await port.refresh()).allBound,true);
 const a=context(definitions[0].binding,'api'),b=context(definitions[1].binding,'web');
 await assert.rejects(()=>port.attach('a',b),/attachment unavailable/);await port.attach('a',a);await port.attach('b',b);assert.equal(attached.length,2);
 await port.complete('a',a.lease.leaseId);assert.equal(completed[0][0],launches[0].sessionId);
 remote[1].phase='REVOKED';await assert.rejects(()=>port.refresh(),/revoked/);
 await port.stop();await port.stop();assert.equal(stopped,1);assert.ok(port.slots().every(s=>s.state==='UNAVAILABLE'));
 await assert.rejects(()=>port.attach('a',a),/unavailable/);
});
