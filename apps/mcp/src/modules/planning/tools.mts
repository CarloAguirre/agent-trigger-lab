import type {createPlanningBridge} from './planning-bridge.mjs';
import {exact} from '../../shared/security/tickets.mjs';
import {toolText,toolUnavailable,type RpcReply} from '../../protocol/reply.mjs';
const names=['get_taskflow_plan_context_v67','submit_taskflow_plan_v67','get_project_plan_context_v7','submit_project_plan_v7'];
export function planningTool(bridge:ReturnType<typeof createPlanningBridge>,name:string,args:unknown):RpcReply|undefined{
 if(!names.includes(name))return;
 try{
  const claim=name.startsWith('get_'),protocol=name.endsWith('_v7')?2:1;
  if(!exact(args,claim?['ticket']:['ticket','proposal']))throw Error('Invalid arguments');
  const payload=claim?bridge.claim(args.ticket,protocol):bridge.submit(args.ticket,args.proposal,protocol);
  return toolText(protocol===2?(claim?'Contexto de planificación en structuredContent.':'Propuesta recibida. Requiere revisión local. Si el usuario lo solicitó, muestra el Runner con open_project_runner_v7; no autorices ejecución.'):JSON.stringify(payload),payload);
 }catch{return toolUnavailable('Solicitud no disponible o propuesta rechazada. No reintentar automáticamente.')}
}
