import {isAbsolute,join} from 'node:path';
import {homedir} from 'node:os';
import {createLocalProofStore} from './proof-store.mjs';
import {validWorkspaceView} from '@agent/contracts/workspace-view';
import {setTimeout as delay} from 'node:timers/promises';
import {activityTimeStart,activityTimeEndPrefix,unifiedId,unifiedSecret,validUnifiedStatus,validUnifiedPlanningContext,type UnifiedLaunchStatus,type ClaudeLocalEvidence,validClaudeLocalScope,matchesClaudeLocalEvidence} from '@agent/contracts';
import {validatePlan,hash} from '@agent/contracts/planning';
import type {UnifiedLinkClient} from '../workspace/unified-link-client.mjs';
import type {createActivityBridge} from '../execution/activity-bridge.mjs';
import {exact,record} from '../../shared/security/tickets.mjs';
import {createClaudeProgress,type ProgressSink} from './progress.mjs';
import {validClaudeActivity,type ClaudeWorker} from './worker.mjs';
import {prepareParallelWave} from './parallel-wave.mjs';
import {planningRejectionReason} from './plan-prevalidation.mjs';

type Bridge=ReturnType<typeof createActivityBridge>;
type Log=(message:string)=>void;

// This is a trusted local host, not an MCP tool callable by a model.
// It consumes the same one-time Play grant, reviewed snapshot, and activity
// tickets as Desktop. No second scheduler, no model-visible relay secrets.
export function createClaudeCoordinator(client:UnifiedLinkClient,activity:Bridge,worker:ClaudeWorker|((workspace:string)=>ClaudeWorker),{log=console.log,pollMs=3000,proofRoot=join(homedir(),'.agent-trigger-lab','local-proofs')}:{log?:Log;pollMs?:number;proofRoot?:string}={}){
 if(!client.start||!client.stop)throw Error('Claude requires execution-authorized ACC runtime');
 const progress=createClaudeProgress();
 const proofs=new Map<string,ClaudeLocalEvidence>();
 const journal=createLocalProofStore(proofRoot);
 const proofKey=(s:import('@agent/contracts').ClaudeLocalScope)=>JSON.stringify([s.projectId,s.proposalHash,s.activityId,s.base,s.commit,s.verificationOnly===true]);
 function evidence(scope:unknown){if(!validClaudeLocalScope(scope))throw Error('Invalid local evidence scope');const p=proofs.get(proofKey(scope));return matchesClaudeLocalEvidence(p,scope)?structuredClone(p):journal.read(scope)}
 let active:{launchId:string;controller:AbortController;completion:Promise<void>}|null=null;
 async function run(launchId:string,bootstrap:string,controller:AbortController,selectedWorker:ClaudeWorker,emit:ProgressSink,folder?:string){
  const signal=controller.signal;let session:string|undefined,token:string|undefined,monitor:ReturnType<typeof setInterval>|undefined,checking=false,finished=false,normal=false;
  let binding:UnifiedLaunchStatus|undefined;let stage='link';let currentEmit=emit;let published:{activityId:string;commit:string}|undefined;
  function completedView(reply:Record<string,unknown>){const v=reply.workspace;return !!published&&validWorkspaceView(v)&&v.projectId===binding?.projectId&&v.proposalHash===binding?.proposalHash&&v.activities.some(a=>a.id===published!.activityId&&a.phase==='VERIFIED'&&a.commit===published!.commit)}
  function assertLive(){if(signal.aborted||!binding||Date.now()>=binding.expiresAt)throw Error('Launch stopped or expired')}
  async function verify(requireRunning=false){
   assertLive();
   if(!session)throw Error('Session unavailable');
   const s=await client.status(launchId,session);
   if(!validUnifiedStatus(s)||s.projectId!==binding!.projectId||s.launchId!==launchId||s.expiresAt!==binding!.expiresAt||['STOPPED','EXPIRED','PAUSED'].includes(s.phase)||requireRunning&&(s.phase!=='RUNNING'||s.proposalHash!==binding!.proposalHash))throw Error('Launch no longer authorized');
   assertLive();
   if(token&&!activity.heartbeat(token,2))throw Error('Execution session revoked');
   return s;
  }
  try{
   const linked=await client.link(launchId,bootstrap);
   if(!validUnifiedStatus(linked.status)||linked.status.launchId!==launchId||!unifiedSecret(linked.session)||!['LINKED','PLAN_VALIDATED'].includes(linked.status.phase))throw Error('Invalid local launch');
   binding=linked.status;session=linked.session;assertLive();emit('[ACC] Workspace autorizado');
   monitor=setInterval(()=>{if(checking||finished||signal.aborted)return;checking=true;void verify().catch(()=>{if(!published)controller.abort()}).finally(()=>{checking=false})},pollMs);
   monitor.unref?.();
   stage='context';const snapshot=await client.context(launchId,session);
   if(!validUnifiedPlanningContext(snapshot)||snapshot.context.projectId!==binding.projectId)throw Error('Invalid planning context');
   if(binding.phase==='LINKED'){
    stage='planning';log('Claude Code: planning scoped EDT with Pstack.');
    emit('[ACC] Planificando EDT con Pstack');const proposal=await selectedWorker.plan(snapshot,signal,binding.expiresAt,emit,binding.profile?.efficiency??'BALANCED',binding.profile?.postgres===true);
    stage='prevalidation';const plan=validatePlan(snapshot.context,proposal);
    await verify();
    stage='submit plan';const validated=await client.submit(launchId,session,proposal);
    if(!validUnifiedStatus(validated)||validated.launchId!==launchId||validated.projectId!==binding.projectId||validated.expiresAt!==binding.expiresAt||validated.phase!=='PLAN_VALIDATED'||validated.proposalHash!==plan.proposalHash)throw Error('Plan not confirmed');
    binding=validated;emit('[ACC] Plan validado');
   }
   await verify();
   stage='start runner';const started=await client.start!(launchId,session);
   if(!validUnifiedStatus(started.status)||started.status.launchId!==launchId||started.status.projectId!==binding.projectId||started.status.expiresAt!==binding.expiresAt||started.status.phase!=='RUNNING'||started.status.proposalHash!==binding.proposalHash)throw Error('Execution start not confirmed');
   binding=started.status;
   if(started.ticket===null){
    // Existing reconcile-only path owns the outstanding commit. Do not
    // silently reissue or stop a runner already checking evidence.
    if(started.runnerPhase==='RECONCILING'){normal=true;return}
    log('Claude Code: runner did not issue an activity; inspect roadmap for required intervention or completed work.');emit('[ACC] Sin actividad autorizada; consulta el roadmap');return;
   }
   if(!unifiedSecret(started.ticket))throw Error('Invalid first activity ticket');
   const armed=record(activity.sessionCall({action:'arm',code:started.ticket},2));
   if(armed.phase!=='ACTIVE'||armed.repository!==snapshot.context.repository.name||!unifiedSecret(armed.token))throw Error('Session not armed');
   token=armed.token;
   const seen=new Set<string>();
   while(!signal.aborted){
    assertLive();
    // Poll only outside model execution. Heartbeats keep the session live
    // without dispatching another job while the current worker is running.
    const reply=record(activity.sessionCall({action:'poll',code:token},2));
    if(reply.phase==='STOPPED'){normal=true;currentEmit(completedView(reply)?'[ACC] Commit verificado por ACC; sesión finalizada':'[ACC] Sesión finalizada; consulta el roadmap');if(completedView(reply))published=undefined;break}
    if(reply.phase==='WAITING'){await delay(pollMs,undefined,{signal});continue}
    if(reply.phase!=='READY'||reply.repository!==snapshot.context.repository.name||!unifiedSecret(reply.ticket)||typeof reply.activityId!=='string'||seen.has(reply.activityId))throw Error('Invalid or duplicate activity offer');
    await verify(true);published=undefined;
    stage='claim activity';const context=activity.claim(reply.ticket,2);
    if(!validClaudeActivity(context)||context.projectId!==binding.projectId||context.proposalHash!==binding.proposalHash||context.repository!==snapshot.context.repository.name||context.activityId!==reply.activityId)throw Error('Activity does not match reviewed plan');
    seen.add(context.activityId);currentEmit=(message)=>emit(message,context.activityId);
    const wbs=typeof context.activity.wbs==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(context.activity.wbs)?context.activity.wbs:String(seen.size);
    currentEmit('[ACC] Actividad '+wbs+' · desarrollo autorizado');
    if(Array.isArray(context.activity.principles))for(const principle of context.activity.principles)if(typeof principle==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(principle))currentEmit('[Pstack] Principio previsto: '+principle);
    stage='local implementation and validation';log('Claude Code: implementing one authorized activity; local checks before publication.');
    // Never exceed either the explicit project grant or the bridge activity authorization.
    const boundedContext={...context,expiresAt:Math.min(context.expiresAt,binding.expiresAt)};
    if(context.parallelActivities!==undefined&&binding.profile?.parallel!==true)throw Error('Invalid parallel activity scope');
    if(binding.profile?.parallel===true){
     if(!folder||typeof worker!=='function')throw Error('Parallel worktree factory unavailable');
     await prepareParallelWave({folder,primary:boundedContext,capacity:binding.profile.maxAgents??1,signal,authorize:async()=>{await verify(true)},worker,emit,efficiency:binding.profile.efficiency??'BALANCED',postgres:binding.profile.postgres===true});
    }
    const outcome=await (async()=>{const started=performance.now();currentEmit(activityTimeStart);try{return await selectedWorker.develop(boundedContext,signal,async()=>{await verify(true)},proof=>{assertLive();const scope={projectId:context.projectId,activityId:context.activityId,proposalHash:context.proposalHash,repository:context.repository,branch:context.branch,base:context.base,commit:proof.commit,...(proof.verificationOnly?{verificationOnly:true as const}:{})};if(!matchesClaudeLocalEvidence(proof,scope)||(binding?.profile?.postgres===true)!==!!proof.postgres||proof.completedAt>boundedContext.expiresAt||proof.completedAt>Date.now())throw Error('Invalid local validation proof');const stored=journal.read(scope);if(!stored)journal.save(scope,proof);if(proofs.size>=100)proofs.delete(proofs.keys().next().value!);proofs.set(proofKey(scope),structuredClone(stored??proof));currentEmit('[ACC] ACC-EXE-002 · Evidencia persistida antes del push')},currentEmit,binding.profile?.maxAgents??1,binding.profile?.efficiency??'BALANCED',binding.profile?.postgres===true,undefined,binding.profile?.parallel===true);}finally{currentEmit(activityTimeEndPrefix+Math.max(0,Math.round(performance.now()-started)))}})();
    if(!/^[a-f0-9]{40}$/.test(outcome.commit))throw Error('Worker returned no verified commit');
    published={activityId:context.activityId,commit:outcome.commit};stage='post-push reconciliation';
    if(outcome.commit===context.base){log('ACC: existing SHA validated; waiting for reconciliation.');currentEmit('[ACC] SHA '+outcome.commit.slice(0,7)+' verificado sin cambios; esperando confirmación');}
    else{log('Claude Code: published scoped commit '+outcome.commit.slice(0,7)+'; waiting for ACC verification.');currentEmit('[ACC] Commit '+outcome.commit.slice(0,7)+' publicado; esperando verificación');}
    // Only the general runner can authorize another activity after CI.
   }
  }catch(e){
   // Do not print arbitrary model output, command stderr, or authorization tokens.
   const known=['Local workspace contains uncommitted changes; preserve them before Play','Local HEAD does not match authorized SHA; synchronize before Play','GitHub origin differs from ACC','Authorized SHA changed','Local integration branch has diverged; preserve local commits','Claude local validation requires npm build/test scripts','Install failed','Baseline build or tests are failing; no unverified repair','Local build/test failed after bounded repair attempts; no push','Claude execution not confirmed or permissions denied','Claude Code returned a nonzero exit code; check authentication and permissions','Executable not found: claude','Executable not found: git','Executable not found: node','npm CLI not found alongside Node','Command cancelled, expired or exceeded output limit','Command cancelled','Command timed out','Command output limit exceeded','Command exited without status','Claude authorization expired','TDD checkpoint does not match authorized base or test scope','Implementation checkpoint does not match authorized base or scope','Automatic checkpoint does not match authorized scope or local changes','Invalid persisted local evidence','Conflicting persisted local evidence','Executable not found: docker','Project PostgreSQL requires a local Docker context','Project PostgreSQL Docker operation failed','Project PostgreSQL container identity mismatch','Project PostgreSQL volume identity mismatch','Project PostgreSQL volume exists without matching container','Project PostgreSQL container unavailable','Project PostgreSQL readiness failed','Project PostgreSQL administration failed','Project PostgreSQL role identity mismatch','Project PostgreSQL database identity mismatch','Project PostgreSQL connection failed','Project PostgreSQL validation database limit reached','Project PostgreSQL migration history changed','Invalid project PostgreSQL SQL inventory','PostgreSQL profile permits only dependency changes and verified additive test scripts in package manifests','Project dependency must use an exact registry version','Invalid project dependency manifest path','Dependency lockfile is outside approved activity scope','Dependency lockfile must be generated by ACC','Recovered implementation failed validation; no Claude invoked, no push','Change outside exact activity scope','Execution session revoked','Launch no longer authorized','Launch stopped or expired','Planning changed repository','Native executable failed to start','Claude specialist review failed; no writes authorized','Read-only team changed repository','Invalid agent capacity','Invalid parallel activity scope','Parallel worktree factory unavailable','Invalid parallel candidate capacity','Parallel candidate failed; worktrees preserved, no publication','Parallel candidate scope or base mismatch','Parallel candidate no longer matches the integration base; review required','Claude writer session could not be verified','Repeated repair without progress; checkpoint preserved, no push','Visual gate unavailable; inspect Playwright, ports, fonts and runtime','Visual gate activity order unavailable','Visual gate returned invalid evidence','Pixel Perfect failed on committed SHA; no push','Local build/test or Pixel Perfect failed after bounded repair attempts; no push'];
   if(published){normal=true;currentEmit('[ACC] Commit '+published.commit.slice(0,7)+' conservado; conciliación a cargo de ACC. No se ejecutará otro commit.');return}
   const message=planningRejectionReason(e)??(e instanceof Error&&known.includes(e.message)?e.message:'Unconfirmed operation; inspect local configuration and runner state.');
   log('Claude Code: stopped at '+stage+' · '+message);currentEmit('[ACC] Detenido en '+stage+' · '+message);
  }finally{
   finished=true;if(monitor)clearInterval(monitor);
   if(signal.aborted)currentEmit('[ACC] Pausa · procesos de esta ejecución finalizados');
   if(token&&!normal)try{activity.sessionCall({action:'stop',code:token},2)}catch{}
   if(session&&(!normal||token&&!published))try{await client.stop!(launchId,session)}catch{/* revoked or ambiguous: never replay */}
  }
 }
 function start(value:unknown){
  if(active||!exact(value,typeof worker==='function'?['launchId','bootstrap','workspace']:['launchId','bootstrap'])||!unifiedId(value.launchId)||!unifiedSecret(value.bootstrap))throw Error('Local Claude launch unavailable');
  if(typeof worker==='function'&&(typeof value.workspace!=='string'||!isAbsolute(value.workspace)||value.workspace.length>1000||/[\x00-\x1f]/.test(value.workspace)))throw Error('Invalid paired workspace');
  const selectedWorker=typeof worker==='function'?worker(value.workspace as string):worker;
  const controller=new AbortController(),job={launchId:value.launchId,controller,completion:Promise.resolve()};
  active=job;
  job.completion=run(value.launchId,value.bootstrap,controller,selectedWorker,progress.begin(value.launchId),typeof value.workspace==='string'?value.workspace:undefined).finally(()=>{if(active===job)active=null});
  return {accepted:true};
 }
 async function stop(launchId?:string){const job=active;if(job&&(!launchId||job.launchId===launchId)){job.controller.abort();await job.completion}}
 return {start,stop,evidence,progress:progress.read,busy:()=>active!==null};
}
