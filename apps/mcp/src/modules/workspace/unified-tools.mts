import {randomBytes} from 'node:crypto';
import {unifiedId,unifiedSecret,validUnifiedStatus,type UnifiedLaunchStatus} from '@agent/contracts';
import {exact,digest,matchesTicket} from '../../shared/security/tickets.mjs';
import {result,toolText,toolUnavailable,type RpcReply} from '../../protocol/reply.mjs';
import type {UnifiedLinkClient} from './unified-link-client.mjs';
export const unifiedWorkspaceUri='ui://widget/agent-control-workspace-v81.html';
const idSchema={type:'string',pattern:'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'};
const secretSchema={type:'string',pattern:'^[a-f0-9]{64}$'};
const outputSchema={type:'object',properties:{launchId:idSchema,projectId:idSchema,phase:{type:'string',enum:['WAITING_LINK','LINKED','PLAN_VALIDATED','RUNNING','PAUSED','STOPPED','EXPIRED']},version:{type:'integer',minimum:0},expiresAt:{type:'integer'},proposalHash:{anyOf:[secretSchema,{type:'null'}]}},required:['launchId','projectId','phase','version','expiresAt','proposalHash'],additionalProperties:false};
export const unifiedWorkspaceTools=[
 {name:'open_project_workspace_v81',title:'Agent Control Workspace · v8.1',description:'Vincula exclusivamente la autorización temporal emitida por Play en ACC. Consume el código una sola vez y abre la vista de inicialización. No crea autorizaciones, aprueba planes ni despacha actividades.',inputSchema:{type:'object',properties:{launchId:idSchema,bootstrap:secretSchema},required:['launchId','bootstrap'],additionalProperties:false},outputSchema,annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false,idempotentHint:false},_meta:{ui:{resourceUri:unifiedWorkspaceUri,visibility:['model']},'openai/outputTemplate':unifiedWorkspaceUri,'openai/ui':{entrypoints:[{type:'thread'}]}}},
 {name:'get_unified_workspace_status_v81',title:'Estado del workspace',description:'Consulta el estado de una vinculación existente. Solo lectura, sin credenciales del backend ni nuevas actividades.',inputSchema:{type:'object',properties:{launchId:idSchema,viewKey:secretSchema},required:['launchId','viewKey'],additionalProperties:false},outputSchema,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true},_meta:{ui:{visibility:['app']},'openai/widgetAccessible':true}}
];
type Binding={id:string;session:string;viewDigest:Buffer;expiresAt:number;version:number};
export function createUnifiedWorkspaceTools(client:UnifiedLinkClient,now=Date.now){
 // The backend session never leaves this process. The app receives a
 // short-lived read-only capability, not the internal session or bridge key.
 let binding:Binding|undefined,opening=false;
 function available(s:UnifiedLaunchStatus,id:string){return validUnifiedStatus(s)&&s.launchId===id&&s.expiresAt>now()&&s.phase!=='STOPPED'&&s.phase!=='EXPIRED'}
 async function call(name:string,args:unknown):Promise<RpcReply>{
  const unavailable=()=>toolUnavailable('Workspace no disponible. Consulta ACC; no repitas la vinculación automáticamente.');
  if(name==='open_project_workspace_v81'){
   if(opening||!exact(args,['launchId','bootstrap'])||!unifiedId(args.launchId)||!unifiedSecret(args.bootstrap))return unavailable();
   opening=true;
   try{
    const linked=await client.link(args.launchId,args.bootstrap);
    if(!available(linked.status,args.launchId)||linked.status.phase!=='LINKED'||!unifiedSecret(linked.session))return unavailable();
    const viewKey=randomBytes(32).toString('hex');
    binding={id:args.launchId,session:linked.session,viewDigest:digest(viewKey),expiresAt:linked.status.expiresAt,version:linked.status.version};
    return result({content:[{type:'text',text:'Workspace vinculado. Inicialización pendiente; no se ha iniciado ejecución.'}],structuredContent:linked.status,_meta:{unifiedView:{launchId:binding.id,viewKey}}});
   }catch{return unavailable()}finally{opening=false}
  }
  if(name==='get_unified_workspace_status_v81'){
   const b=binding;
   if(!b||!exact(args,['launchId','viewKey'])||args.launchId!==b.id||!matchesTicket(args.viewKey,b.viewDigest))return unavailable();
   if(now()>=b.expiresAt){binding=undefined;return unavailable()}
   try{
    const s=await client.status(b.id,b.session);
    if(binding!==b||!available(s,b.id)||s.version<b.version||s.expiresAt!==b.expiresAt){if(binding===b)binding=undefined;return unavailable()}
    b.version=s.version;
    return toolText('Estado del workspace.',s);
   }catch{if(binding===b)binding=undefined;return unavailable()}
  }
  return unavailable();
 }
 return {call};
}
