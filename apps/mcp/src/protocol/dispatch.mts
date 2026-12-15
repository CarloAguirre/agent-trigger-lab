import {tools} from './catalog.mjs';
import {result,error,type RpcReply} from './reply.mjs';
import {listResources,readResource} from '../resources/registry.mjs';
import {planningTool} from '../modules/planning/tools.mjs';
import {executionTool} from '../modules/execution/tools.mjs';
import type {createPlanningBridge} from '../modules/planning/planning-bridge.mjs';
import type {createActivityBridge} from '../modules/execution/activity-bridge.mjs';
import type {createDiagnostics} from '../modules/legacy/diagnostics.mjs';
import type {Dict} from '../shared/security/tickets.mjs';
import {pstackTools,createPstackTools} from '../modules/methodology/pstack.mjs';
import {createUnifiedWorkspaceTools} from '../modules/workspace/unified-tools.mjs';
import {unifiedWorkspaceResource,unifiedExecutionResource,readUnifiedWorkspace} from '../resources/unified-workspace.mjs';
const versions=['2025-11-25','2025-06-18','2025-03-26'];
export function createDispatch(planning:ReturnType<typeof createPlanningBridge>,activity:ReturnType<typeof createActivityBridge>,diagnostics:ReturnType<typeof createDiagnostics>,unified?:ReturnType<typeof createUnifiedWorkspaceTools>,pstackOnly=false){
 const pstack=createPstackTools();
 return async (method:string,params:Dict):Promise<RpcReply>=>{
  switch(method){
   case 'initialize':return result({protocolVersion:typeof params.protocolVersion==='string'&&versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],serverInfo:{name:'agent-trigger-lab',version:'0.1.0'},capabilities:{tools:{},resources:{}}});
   case 'ping':return result({});
   case 'tools/list':return result({tools:pstackOnly?pstackTools:unified?[...tools,...unified.catalog,...pstackTools]:tools});
   case 'resources/list':return result({resources:pstackOnly?[]:unified?[...listResources(),unified.executionEnabled?unifiedExecutionResource:unifiedWorkspaceResource]:listResources()});
   case 'resources/templates/list':return result({resourceTemplates:[]});
   case 'resources/read':{if(pstackOnly)return error(-32602,'Unknown resource');const resource=readResource(params.uri)??(unified?readUnifiedWorkspace(params.uri,unified.executionEnabled):null);return resource?result(resource):error(-32602,'Unknown resource')}
   case 'tools/call':{
    const name=params.name;if(typeof name!=='string')return error(-32602,'Unknown tool');
    const args=params.arguments??{};
    if((unified||pstackOnly)&&pstackTools.some(t=>t.name===name))return pstack.call(name,args);
    if(pstackOnly)return error(-32602,'Unknown tool');
    if(unified&&unified.catalog.some(t=>t.name===name))return unified.call(name,args);
    if(!tools.some(t=>t.name===name))return error(-32602,'Unknown tool');
    return executionTool(activity,name,args)??planningTool(planning,name,args)??diagnostics.tool(name,args);
   }
   default:return error(-32601,'Method not found');
  }
 };
}
