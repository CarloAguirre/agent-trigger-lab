import {StringDecoder} from 'node:string_decoder';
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
// Show observed tool calls and outcomes, not model prompts, private thinking,
// arbitrary tool arguments/results, source contents or raw stderr.
const names:Record<string,string>={Read:'Leer archivo',Glob:'Buscar archivos',Grep:'Buscar código',Edit:'Editar archivo',Write:'Escribir archivo',mcp__acc_pstack__get_pstack_catalog_v83:'Consultar catálogo Pstack',mcp__acc_pstack__get_pstack_document_v83:'Consultar documento Pstack'};
export function createClaudeStream(emit:ProgressSink,paths:readonly string[]=[]){
 const decoder=new StringDecoder('utf8');let pending='',finished=false,result:Record<string,unknown>|undefined,invalid=false;
 const tools=new Map<string,string>();
 const safeEmit=(m:string)=>{try{emit(m)}catch{/* telemetry never authorizes or interrupts execution */}};
 function line(raw:string){
  if(!raw.trim())return;
  let data:Record<string,unknown>;
  try{data=record(JSON.parse(raw))}catch{invalid=true;return}
  if(result){invalid=true;return}
  if(data.type==='result'){result=data;return}
  if(data.type==='system'&&data.subtype==='init'){safeEmit('[Claude] Sesión iniciada');return}
  if(data.type!=='assistant'&&data.type!=='user')return;
  const content=record(data.message).content;if(!Array.isArray(content))return;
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
    safeEmit('[Claude] Mensaje de trabajo emitido');
   }
  }
 }
 function feed(text:string){pending+=text;let i:number;while((i=pending.indexOf('\n'))>=0){line(pending.slice(0,i));pending=pending.slice(i+1)}}
 return {
  write(chunk:Buffer){if(!finished)feed(decoder.write(chunk))},
  finish(){if(!finished){finished=true;feed(decoder.end());if(pending.trim())line(pending);pending=''}if(invalid||!result)throw Error('Claude stream missing or invalid final result');return result}
 };
}
