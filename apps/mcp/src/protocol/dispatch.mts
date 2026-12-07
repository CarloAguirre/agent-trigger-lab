import {tools} from './catalog.mjs';
import {result,error,type RpcReply} from './reply.mjs';
import {listResources,readResource} from '../resources/registry.mjs';
import {planningTool} from '../modules/planning/tools.mjs';
import {executionTool} from '../modules/execution/tools.mjs';
import type {createPlanningBridge} from '../modules/planning/planning-bridge.mjs';
import type {createActivityBridge} from '../modules/execution/activity-bridge.mjs';
import type {createDiagnostics} from '../modules/legacy/diagnostics.mjs';
import type {Dict} from '../shared/security/tickets.mjs';
import {createUnifiedWorkspaceTools} from '../modules/workspace/unified-tools.mjs';
import {unifiedWorkspaceResource,unifiedExecutionResource,readUnifiedWorkspace} from '../resources/unified-workspace.mjs';
import type {createMultiAgentTools} from '../modules/workspace/multi-agent-tools.mjs';
import {multiAgentResource,readMultiAgentResource} from '../resources/multi-agent.mjs';
import {hostProbeResource,readHostProbeResource} from '../resources/host-probe.mjs';
const versions=['2025-11-25','2025-06-18','2025-03-26'];
export function createDispatch(planning:ReturnType<typeof createPlanningBridge>,activity:ReturnType<typeof createActivityBridge>,diagnostics:ReturnType<typeof createDiagnostics>,unified?:ReturnType<typeof createUnifiedWorkspaceTools>,multi?:ReturnType<typeof createMultiAgentTools>,multiPlanning?:ReturnType<typeof createUnifiedWorkspaceTools>){
 return async (method:string,params:Dict):Promise<RpcReply>=>{
  switch(method){
   case 'initialize':return result({protocolVersion:typeof params.protocolVersion==='string'&&versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],serverInfo:{name:'agent-trigger-lab',version:'0.1.0'},capabilities:{tools:{},resources:{}}});
   case 'ping':return result({});
   case 'tools/list':return result({tools:multi?[...multi.catalog,...(multiPlanning?.catalog??[])]:unified?[...tools,...unified.catalog]:tools});
   case 'resources/list':return result({resources:multi?[multiAgentResource,hostProbeResource,...(multiPlanning?[unifiedWorkspaceResource]:[])]:unified?[...listResources(),unified.executionEnabled?unifiedExecutionResource:unifiedWorkspaceResource]:listResources()});
   case 'resources/templates/list':return result({resourceTemplates:[]});
   case 'resources/read':{if(multi){const resource=readMultiAgentResource(params.uri)??readHostProbeResource(params.uri)??(multiPlanning?readUnifiedWorkspace(params.uri):null);return resource?result(resource):error(-32602,'Unknown resource')}const resource=readResource(params.uri)??(unified?readUnifiedWorkspace(params.uri,unified.executionEnabled):null);return resource?result(resource):error(-32602,'Unknown resource')}
   case 'tools/call':{
    const name=params.name;if(typeof name!=='string')return error(-32602,'Unknown tool');
    const args=params.arguments??{};
    if(multi){if(multiPlanning?.catalog.some(t=>t.name===name))return multiPlanning.call(name,args);return multi.call(name,args);}
    if(unified&&unified.catalog.some(t=>t.name===name))return unified.call(name,args);
    if(!tools.some(t=>t.name===name))return error(-32602,'Unknown tool');
    return executionTool(activity,name,args)??planningTool(planning,name,args)??diagnostics.tool(name,args);
   }
   default:return error(-32601,'Method not found');
  }
 };
}
