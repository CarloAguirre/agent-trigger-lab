import {StringDecoder} from 'node:string_decoder';
import {claudeUsageFromResult,type ClaudeUsageSample,type ClaudeUsagePhase} from '@agent/contracts';
import {pstackDocuments} from '../methodology/pstack-snapshot.mjs';
import {record} from '../../shared/security/tickets.mjs';
export type ProgressSink=(message:string,activityId?:string)=>void;
export interface ProgressEntry {seq:number;at:number;message:string;activityId:string|null}
export function createClaudeProgress(now=Date.now){
 let launch:string|undefined,seq=0,entries:ProgressEntry[]=[];
 return {
  begin(id:string){launch=id;entries=[];return (message:string,activityId?:string)=>{if(launch!==id||typeof message!=='string'||!message||message.length>400||/[\x00-\x1f\x7f]/.test(message))return;entries.push({seq:++seq,at:now(),message,activityId:activityId??null});if(entries.length>300)entries.shift()}},
  read(id:string,after:number){if(launch!==id)return {events:[],cursor:after};const events=entries.filter(e=>e.seq>after).slice(0,100).map(e=>({...e}));return {events,cursor:events.at(-1)?.seq??after}}
 };
}
// Public assistant text only. Withhold obvious credentials, code dumps and
// structured payloads; filtering is best-effort, not a confidentiality boundary.
// Keep each event compatible with the existing 400-character journal/connector.
export function assistantLogMessages(text:string):string[]{
 const withheld='[Claude] Mensaje omitido por posible contenido sensible o estructurado';
 if(text.length>32000)return [withheld];
 const normalized=text.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
 if(!normalized)return [];
 if(/```|-----BEGIN [^-]+-----|(?:^|\s)[{\[]\s*["{\[]|(?:authorization|bearer)\s+[\w.+/=-]{8,}|(?:password|passwd|contrase(?:ñ|n)a|token|secret|api[_ -]?key|clave|credential|credencial|database_url|connection[_ -]?string)\s*[:=]\s*\S|(?:gh[pousr]_|github_pat_|sk-(?:ant-)?|xox[baprs]-|AKIA|ASIA)[A-Za-z0-9_-]{8,}|\b[a-f0-9]{64,}\b|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|[a-z][a-z0-9+.-]*:\/\/[^/\s@]+:[^/\s@]+@/i.test(normalized))return [withheld];
 const events:string[]=[];let rest=normalized;
 while(rest&&events.length<6){
  let end=Math.min(rest.length,350);
  if(end<rest.length){const space=rest.lastIndexOf(' ',end);if(space>175)end=space;else if(/[\uD800-\uDBFF]/.test(rest[end-1]))end--;}
  events.push('[Claude] '+rest.slice(0,end).trim());rest=rest.slice(end).trimStart();
 }
 if(rest)events.push('[Claude] Mensaje abreviado por límite de registro');
 return events;
}
// Show observed tool calls, public assistant messages and outcomes, not model
// prompts, private thinking, arbitrary tool arguments/results or raw stderr.
const names:Record<string,string>={Read:'Leer archivo',Glob:'Buscar archivos',Grep:'Buscar código',Edit:'Editar archivo',Write:'Escribir archivo',mcp__acc_pstack__get_pstack_catalog_v83:'Consultar catálogo Pstack',mcp__acc_pstack__get_pstack_document_v83:'Consultar documento Pstack'};
export function createClaudeStream(emit:ProgressSink,paths:readonly string[]=[]){
 const decoder=new StringDecoder('utf8');let pending='',finished=false,result:Record<string,unknown>|undefined,invalid=false;
 const tools=new Map<string,string>();
 const observed=new Map<string,ReturnType<typeof claudeUsageFromResult>>();
 const usageKeys=['input','output','cacheRead','cacheWrite'] as const;
 const safeEmit=(m:string)=>{try{emit(m)}catch{/* telemetry never authorizes or interrupts execution */}};
 function line(raw:string){
  if(!raw.trim())return;
  let data:Record<string,unknown>;
  try{data=record(JSON.parse(raw))}catch{invalid=true;return}
  if(result){invalid=true;return}
  if(data.type==='result'){result=data;return}
  if(data.type==='system'&&data.subtype==='init'){safeEmit('[Claude] Sesión iniciada');return}
  if(data.type!=='assistant'&&data.type!=='user')return;
  const message=record(data.message);
  // Assistant messages may be repeated while streaming. Keep the maximum
  // reported value per native message ID, not a sum of repeated fragments.
  if(data.type==='assistant'&&typeof message.id==='string'&&message.id){
   const sample=claudeUsageFromResult({type:'result',usage:message.usage},'implementation','failed');
   if(usageKeys.some(k=>sample[k]!==null)){
    const old=observed.get(message.id);
    if(old)for(const k of usageKeys)if(old[k]!==null)sample[k]=Math.max(old[k]!,sample[k]??0);
    observed.set(message.id,sample);
   }
  }
  const content=message.content;if(!Array.isArray(content))return;
  for(const rawBlock of content){
   const b=record(rawBlock);
   if(data.type==='assistant'&&b.type==='tool_use'&&typeof b.name==='string'&&Object.hasOwn(names,b.name)){
    const arg=record(b.input),doc=b.name==='mcp__acc_pstack__get_pstack_document_v83'&&typeof arg.path==='string'?pstackDocuments.find(d=>d.path===arg.path):undefined;
    const label=names[b.name]+(doc?' · '+doc.path:'');
    const path=typeof arg.file_path==='string'?arg.file_path.replace(/\\/g,'/'):undefined;
    const exactPath=path&&paths.find(p=>p===path||path.endsWith('/'+p));
    // Only reveal already-authorized relative filenames, never arbitrary input.
    const target=exactPath&&/^[a-zA-Z0-9_./-]{1,180}$/.test(exactPath)?' · '+exactPath:'';
    if(typeof b.id==='string'&&tools.size<200)tools.set(b.id,label);
    safeEmit('[Claude] '+label+target);
   }else if(data.type==='user'&&b.type==='tool_result'&&typeof b.tool_use_id==='string'){
    const label=tools.get(b.tool_use_id);if(label){tools.delete(b.tool_use_id);safeEmit('[Claude] '+label+' · '+(b.is_error===true?'error':'respuesta recibida'))}
   }else if(data.type==='assistant'&&b.type==='text'&&typeof b.text==='string'&&b.text.trim()){
    for(const message of assistantLogMessages(b.text))safeEmit(message);
   }
  }
 }
 function feed(text:string){pending+=text;let i:number;while((i=pending.indexOf('\n'))>=0){line(pending.slice(0,i));pending=pending.slice(i+1)}}
 return {
  write(chunk:Buffer){if(!finished)feed(decoder.write(chunk))},
  observedUsage(phase:ClaudeUsagePhase,outcome:ClaudeUsageSample['outcome']):ClaudeUsageSample{
   // Final result is authoritative whenever available. On interruption only
   // complete parsed message records are counted, explicitly as partial.
   const sample=claudeUsageFromResult(null,phase,outcome);
   for(const k of usageKeys){const known=[...observed.values()].flatMap(v=>v[k]===null?[]:[v[k]!]);if(known.length){const sum=known.reduce((n,v)=>n+v,0);if(Number.isSafeInteger(sum)&&sum<=1e12)sample[k]=sum}}
   if(usageKeys.some(k=>sample[k]!==null))sample.partial=true;
   return sample;
  },
  finish(){if(!finished){finished=true;feed(decoder.end());if(pending.trim())line(pending);pending=''}if(invalid||!result)throw Error('Claude stream missing or invalid final result');return result}
 };
}
