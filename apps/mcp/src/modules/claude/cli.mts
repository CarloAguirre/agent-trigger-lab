import {validPaths,claudeUsageFromResult,encodeClaudeUsage,type ClaudeUsagePhase,type ClaudeEfficiency} from '@agent/contracts';
import {record} from '../../shared/security/tickets.mjs';
import {pstackSource,bundledPstack} from '../methodology/pstack-snapshot.mjs';
import {pstackInstruction,createPstackTools} from '../methodology/pstack.mjs';
import {createClaudeStream,type ProgressSink} from './progress.mjs';
import {runCommand,userEnvironment,type Command} from './process.mjs';
import {phasePstackPaths,conciseHandoff,pragmaticImplementation,invocationTimeout} from './efficiency.mjs';
import {createWriterSession,type ReviewModel,type SessionDispatch} from './session.mjs';

export const proposalSchema={type:'object',properties:{contextHash:{type:'string'},activities:{type:'array',items:{type:'object',properties:{id:{type:'string'},mode:{type:'string',enum:['AGENT','HUMAN','MIXED','EXTERNAL']},objective:{type:'string'},dependencies:{type:'array',items:{type:'string'}},acceptance:{type:'array',items:{type:'string'}},validation:{type:'string'},blockers:{type:'array',items:{type:'string'}},principles:{type:'array',items:{type:'string'}},paths:{type:'array',items:{type:'string'}}},required:['id','mode','objective','dependencies','acceptance','validation','blockers','principles','paths'],additionalProperties:false}}},required:['contextHash','activities'],additionalProperties:false};
export function claudeArguments(paths:string[],planning:boolean,readOnly=false,options:{model?:ReviewModel;session?:SessionDispatch}={}){
 if(options.model&&(!readOnly||planning||!['haiku','sonnet'].includes(options.model)))throw Error('Invalid specialist model');
 if(options.session&&(planning||readOnly||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(options.session.id)))throw Error('Invalid writer session');
 if(planning||readOnly?paths.length!==0:!validPaths(paths))throw Error('Invalid Claude write scope');
 const tools=['Read','Glob','Grep',...(planning||readOnly?[]:['Edit','Write'])];
 // Only the operator's explicitly approved activity paths are pre-authorized.
 // The host retains normal permission checks. No Bash, Git, subagent or unsafe mode.
 const allow=['Read','Glob','Grep','mcp__acc_pstack__get_pstack_catalog_v83','mcp__acc_pstack__get_pstack_document_v83',...paths.flatMap(p=>['Edit(./'+p+')','Write(./'+p+')'])];
 const config={mcpServers:{acc_pstack:{type:'http',url:'http://127.0.0.1:8787/pstack'}}};
 const settings={permissions:{deny:['Bash','PowerShell','Edit(./prototipo/**)','Write(./prototipo/**)',...(readOnly?['Edit','Write','MultiEdit','NotebookEdit','Agent','Task']:[]),'Read(./.env)','Read(./.env.*)','Read(./**/.env)','Read(./**/.env.*)','Read(./**/.git/**)','Read(./**/secrets/**)','Read(./**/credentials/**)']}};
 return ['--print','--output-format','stream-json','--verbose','--permission-mode','default','--tools',tools.join(','),'--allowedTools',allow.join(','),'--strict-mcp-config','--mcp-config',JSON.stringify(config),'--setting-sources','user','--settings',JSON.stringify(settings),...(planning?['--json-schema',JSON.stringify(proposalSchema)]:[]),...(options.model?['--model',options.model]:[]),...(options.session?[options.session.resume?'--resume':'--session-id',options.session.id]:[])];
}
export function parseClaudeOutput(stdout:string,planning:boolean):unknown{
 const data=record(JSON.parse(stdout));
 if(data.type!=='result'||data.subtype!=='success'||data.is_error!==false||Array.isArray(data.permission_denials)&&data.permission_denials.length>0)throw Error('Claude execution not confirmed or permissions denied');
 if(planning){
  if(data.structured_output!==undefined)return data.structured_output;
  if(typeof data.result!=='string')throw Error('Claude returned no structured plan');
  return JSON.parse(data.result);
 }
 if(typeof data.result!=='string')throw Error('Claude returned no result');
 return data.result;
}
export const claudeHostPolicy='En Claude Code, ACC es el ejecutor autorizado de Git, instalación, build, test, evidencia local y publicación. Tú planificas o editas archivos del alcance; ACC ejecuta los comandos de validación tras tus cambios y antes de avanzar. No solicites permiso rutinario para Bash ni acceso a GitHub Actions: no necesitas ejecutarlos tú. Una comprobación aún no ejecutada se describe en validation/acceptance, no en blockers. Registra blockers solo para impedimentos concretos verificados que ACC y el agente no pueden resolver dentro del alcance; no inventes ni suprimas impedimentos reales. El plan no declara pruebas realizadas. Aplica íntegramente los principios Pstack incluidos; no vuelvas a consultar documentos ya entregados íntegramente. Consulta el catálogo y recupera documentos adicionales solo si faltan para decidir. No confundas selección de contexto con reducción de criterios.';
export function createClaudeCli(file:string,command:Command=runCommand){
 const methodology=createPstackTools(),writer=createWriterSession();
 return async function run({cwd,paths,planning=false,readOnly=false,phase,efficiency='BALANCED',prompt,repairPrompt,continuationPrompt,activityPaths,model,signal,deadline,emit=()=>{}}:{cwd:string;paths:string[];planning?:boolean;readOnly?:boolean;phase?:ClaudeUsagePhase;efficiency?:ClaudeEfficiency;prompt:string;repairPrompt?:string;continuationPrompt?:string;activityPaths?:readonly string[];model?:ReviewModel;signal:AbortSignal;deadline:number;emit?:ProgressSink}){
  if(deadline<=Date.now()||signal.aborted)throw Error('Claude authorization expired');
  const stream=createClaudeStream(emit,paths);let streamed=false;
  emit('[Pstack] Versión fijada: '+pstackSource.commit);
  const effectivePhase=planning?'plan':readOnly?'review':phase??'implementation';
  const dispatch=writer.begin({cwd,paths,efficiency,phase:effectivePhase,activityPaths});
  const selected=phasePstackPaths(Object.keys(bundledPstack),efficiency,effectivePhase);
  const prior=dispatch?.resume&&dispatch.previousPhase?phasePstackPaths(Object.keys(bundledPstack),efficiency,dispatch.previousPhase):[];
  const delta=selected.filter(path=>!prior.includes(path));
  const core=await methodology.coreContext(path=>emit('[Pstack] Documento verificado e incluido en contexto: '+path),delta);
  const style=effectivePhase==='review'?conciseHandoff:effectivePhase==='implementation'||effectivePhase==='repair'?pragmaticImplementation+(efficiency!=='DEEP'?' '+conciseHandoff:''):'';
  // In a stable order, unchanged principles precede the varying task and
  // reference. Claude Code owns its actual prompt-cache lifecycle.
  const continuation=dispatch?.resume?(effectivePhase==='implementation'?continuationPrompt:repairPrompt):undefined;
  const methodologyContext=dispatch?.resume?'Pstack Full: continúa con los principios y documentos verificados de esta misma sesión, versión '+pstackSource.commit+'. No repitas la lectura de documentos ya disponibles; si falta algún criterio, consulta el catálogo y el documento pertinente. Los documentos nuevos para esta fase se incluyen abajo.':pstackInstruction;
  const request=methodologyContext+'\n\n'+claudeHostPolicy+'\n\n'+core+'\n\n'+style+'\n\n'+(continuation??prompt);
  emit('[Pstack] Contexto metodológico verificado; iniciando Claude Code');
  let final:unknown,outcome:'ok'|'failed'='failed';
  emit('[ACC] Eficiencia Claude v1 | '+effectivePhase+' | '+(model??'default')+' | '+(dispatch?.resume?'resume':'new'));
  try{
  const time=invocationTimeout(effectivePhase,deadline-Date.now());if(time<=0||signal.aborted)throw Error('Claude authorization expired');
  emit('[ACC] Límite de invocación · '+Math.ceil(time/1000)+' s');
  const r=await command(file,claudeArguments(paths,planning,readOnly,{model,session:dispatch}),{cwd,env:userEnvironment(),signal,timeout:time,input:request,maxBytes:8*1024*1024,onStdout:chunk=>{streamed=true;stream.write(chunk)}});
   if(!streamed)stream.write(Buffer.from(r.stdout));
   // A terminal error result can still carry billable usage.
   if(r.code!==0){try{final=stream.finish()}catch{/* metrics unavailable */}throw Error('Claude Code returned a nonzero exit code; check authentication and permissions')}
   final=stream.finish();
   const result=parseClaudeOutput(JSON.stringify(final),planning);
   if(dispatch?.resume&&record(final).session_id!==dispatch.id)throw Error('Claude writer session could not be verified');
   outcome='ok';emit(planning?'[Claude] Respuesta estructurada recibida; pendiente de prevalidación ACC':'[Claude] Respuesta final recibida y validada por ACC');return result;
  }finally{
   const confirmed=writer.finish(dispatch,record(final).session_id,outcome==='ok');
   if(confirmed&&dispatch?.resume)emit(dispatch.previousPhase==='tdd'?'[ACC] ACC-EFF-001 · Sesión TDD a implementación reutilizada y confirmada':'[ACC] ACC-EFF-001 · Sesión de reparación reutilizada y confirmada');
   // Exactly one sample per CLI invocation, including failures. Missing usage is not zero.
   try{emit(encodeClaudeUsage(final?claudeUsageFromResult(final,effectivePhase,outcome):stream.observedUsage(effectivePhase,outcome)))}catch{/* observability must never alter execution */}
  }
 };
}
