import {validParallelActivities,activityTimeStageStart,activityTimeStageEndPrefix,type ClaudeEfficiency} from '@agent/contracts';
import {createValidationQueue,findParallelCandidate,prepareParallelWorktree,withParallelGit,type CandidateStage} from './parallel-candidate.mjs';
import type {ClaudeActivity,ClaudeWorker} from './worker.mjs';
import type {ProgressSink} from './progress.mjs';
import type {Command} from './process.mjs';
import {teamState} from './team.mjs';
import {activateAuthorizedBranch} from './branch-activation.mjs';
import {createAutoCheckpoint} from './auto-checkpoint.mjs';
type Options={folder:string;primary:ClaudeActivity;capacity:number;signal:AbortSignal;authorize:()=>Promise<void>;worker:(folder:string)=>ClaudeWorker;emit:ProgressSink;efficiency:ClaudeEfficiency;postgres:boolean;command?:Command;worktreeRoot?:string};
export function parallelSlotSink(emit:ProgressSink,activityId:string,slot:number,wbs:string):ProgressSink{
 const id=String(slot).padStart(2,'0');
 return message=>{
  const mapped=message.replace(/^\[(ACC|Claude|Pstack|CI local|TDD|Git)\] Agente 01 \| (RUNNING|DONE|FAILED|LOG|USAGE) \| (.*)$/,(all,prefix,kind,body)=>'['+prefix+'] Agente '+id+' | '+kind+' | '+(['RUNNING','DONE','FAILED'].includes(kind)?wbs+' · ':'')+body);
  if(mapped.length<=400)emit(mapped,activityId);
 };
}
export async function runCandidateWave<T>(items:readonly T[],capacity:number,run:(item:T,slot:number)=>Promise<unknown>){
 if(!Number.isInteger(capacity)||capacity<2||capacity>5||!items.length||items.length>capacity)throw Error('Invalid parallel candidate capacity');
 // Every started task is drained before integration or stop. No publication
 // can occur here; caller awaits completion of the entire wave.
 const settled=await Promise.allSettled(items.map((item,i)=>run(item,i+1)));
 if(settled.some(r=>r.status==='rejected'))throw Error('Parallel candidate failed; worktrees preserved, no publication');
}
export async function prepareParallelWave({folder,primary,capacity,signal,authorize,worker,emit,efficiency,postgres,command,worktreeRoot}:Options){
 const siblings=primary.parallelActivities;
 if(siblings!==undefined&&!validParallelActivities(primary.activity,siblings,capacity))throw Error('Invalid parallel activity scope');
 const {parallelActivities:_siblings,...current}=primary;
 // If a previous wave prepared this activity (possibly before a restart),
 // integrate only it now. Never pay twice for already-validated candidates.
 const existing=await withParallelGit(folder,current,signal,authorize,git=>findParallelCandidate(current,git),command);
 if(existing)return true;
 if(!siblings?.length){emit('[ACC] Ejecución individual autorizada',primary.activityId);return false;}
 // A clean checkout from main must be positioned before worktree preparation.
 // If the current activity has unfinished or committed recovery state, let
 // the ordinary worker reconcile it first, without launching a new wave.
 const ready=await withParallelGit(folder,current,signal,authorize,async(git,root)=>{
  const checkpoint=createAutoCheckpoint(current,root,git,git,authorize);
  if(await activateAuthorizedBranch(git,current,authorize,commit=>checkpoint.isRecoverableCommit(commit)))emit('[Git] Rama experimental autorizada activada automáticamente',primary.activityId);
  return await git(['rev-parse','HEAD'])===current.base&&!await git(['status','--porcelain=v1','--untracked-files=all']);
 },command);
 if(!ready){emit('[ACC] Recuperación individual antes de iniciar otra tanda',primary.activityId);return false;}
 const items:ClaudeActivity[]=[current,...siblings.map(a=>({...current,activityId:a.id,activity:a as unknown as Record<string,unknown>,paths:a.paths}))];
 const serializeValidation=createValidationQueue(),prepared:{input:ClaudeActivity;directory:string;stage:CandidateStage}[]=[];
 for(const input of items){
  const found=await withParallelGit(folder,input,signal,authorize,git=>findParallelCandidate(input,git),command);
  if(found)continue;
  const worktree=await prepareParallelWorktree(folder,input,signal,authorize,command,worktreeRoot);
  prepared.push({input,directory:worktree.directory,stage:{branch:worktree.branch,serializeValidation}});
 }
 emit('[ACC] Tanda paralela autorizada · '+items.length+' actividades · '+prepared.length+' implementadores',primary.activityId);
 if(prepared.length)await runCandidateWave(prepared,capacity,async ({input,directory,stage},slot)=>{
  const wbs=typeof input.activity.wbs==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(input.activity.wbs)?input.activity.wbs:String(slot);
  const sink=parallelSlotSink(emit,input.activityId,slot,wbs),started=performance.now();
  sink(activityTimeStageStart);teamState(sink,1,'RUNNING','Desarrollo paralelo');
  try{
   const outcome=await worker(directory).develop(input,signal,authorize,()=>{throw Error('Parallel candidate cannot publish evidence')},sink,1,efficiency,postgres,stage,false);
   // Verify durable ref from the controller workspace, not the worker's
   // claim of completion. Existing branch remains untouched.
   const ref=await withParallelGit(folder,input,signal,authorize,git=>findParallelCandidate(input,git),command);
   if(!ref||ref.commit!==outcome.commit)throw Error('Parallel candidate scope or base mismatch');
  }catch(e){teamState(sink,1,'FAILED','Candidato conservado; requiere revisión');throw e}
  finally{sink(activityTimeStageEndPrefix+Math.max(0,Math.round(performance.now()-started)))}
 });
 emit('[ACC] Tanda paralela validada; integración por orden de la EDT',primary.activityId);
 return true;
}
