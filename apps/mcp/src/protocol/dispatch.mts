import {tools} from './catalog.mjs';
import {result,error,type RpcReply} from './reply.mjs';
import {listResources,readResource} from '../resources/registry.mjs';
import {planningTool} from '../modules/planning/tools.mjs';
import {executionTool} from '../modules/execution/tools.mjs';
import type {createPlanningBridge} from '../modules/planning/planning-bridge.mjs';
import type {createActivityBridge} from '../modules/execution/activity-bridge.mjs';
import type {createDiagnostics} from '../modules/legacy/diagnostics.mjs';
import type {Dict} from '../shared/security/tickets.mjs';
const versions=['2025-11-25','2025-06-18','2025-03-26'];
export function createDispatch(planning:ReturnType<typeof createPlanningBridge>,activity:ReturnType<typeof createActivityBridge>,diagnostics:ReturnType<typeof createDiagnostics>){
 return (method:string,params:Dict):RpcReply=>{
  switch(method){
   case 'initialize':return result({protocolVersion:typeof params.protocolVersion==='string'&&versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],serverInfo:{name:'agent-trigger-lab',version:'0.1.0'},capabilities:{tools:{},resources:{}}});
   case 'ping':return result({});
   case 'tools/list':return result({tools});
   case 'resources/list':return result({resources:listResources()});
   case 'resources/templates/list':return result({resourceTemplates:[]});
   case 'resources/read':{const resource=readResource(params.uri);return resource?result(resource):error(-32602,'Unknown resource')}
   case 'tools/call':{
    const name=params.name;if(typeof name!=='string'||!tools.some(t=>t.name===name))return error(-32602,'Unknown tool');
    const args=params.arguments??{};
    return executionTool(activity,name,args)??planningTool(planning,name,args)??diagnostics.tool(name,args);
   }
   default:return error(-32601,'Method not found');
  }
 };
}
