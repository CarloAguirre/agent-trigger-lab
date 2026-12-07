import {isLocalCdBranch,isSha,type LocalCdCandidate,type LocalCdGateResult,type LocalCdEvidence} from '@agent/contracts';
import type {LocalCdGate} from '../../local-cd/local-cd.service.js';
/** One editor worker, one candidate at a time. Queue ownership belongs to the
 * coordinator. A PASS is consumed only for the exact immutable job identity. */
export function createCandidateCdQueue(gate:LocalCdGate,now=Date.now){
 let active:LocalCdCandidate|undefined,closed=false;
 function check(c:LocalCdCandidate):LocalCdGateResult{
  if(closed||!isLocalCdBranch(c.projectId,c.branch,true)||!(c.branch.startsWith('experiment/candidate-')||c.branch==='experiment/integration-'+c.projectId)||!isSha(c.commit)||now()>=c.expiresAt)return {phase:'UNAVAILABLE'};
  if(active&&JSON.stringify(active)!==JSON.stringify(c))return {phase:'UNAVAILABLE'};
  active??=structuredClone(c);
  return gate.check(active);
 }
 function consume(c:LocalCdCandidate):LocalCdEvidence{
  if(!active||JSON.stringify(active)!==JSON.stringify(c))throw Error('Candidate CD not owned');
  const r=check(c);if(r.phase!=='PASS'||r.evidence.commit!==c.commit||r.evidence.runId!==c.runId)throw Error('Candidate CD not verified');
  gate.cancel(c.projectId);active=undefined;return structuredClone(r.evidence);
 }
 function stop(){closed=true;if(active)gate.cancel(active.projectId);active=undefined}
 return {check,consume,stop};
}
