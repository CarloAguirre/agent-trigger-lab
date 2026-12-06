import {pathToFileURL} from 'node:url';
import {createPlanningBridge} from './modules/planning/planning-bridge.mjs';
import {createActivityBridge} from './modules/execution/activity-bridge.mjs';
import {createDiagnostics,type Log} from './modules/legacy/diagnostics.mjs';
import {createDispatch} from './protocol/dispatch.mjs';
import {createPublicServer} from './transport/public.mjs';
import {createAdminServer} from './transport/admin.mjs';
import {localPort} from './transport/http.mjs';
import {readMcpPorts,LOOPBACK} from './config/ports.mjs';
import {createUnifiedWorkspaceTools} from './modules/workspace/unified-tools.mjs';
import {createUnifiedLinkClient,type UnifiedLinkClient} from './modules/workspace/unified-link-client.mjs';
export function createLab({log=console.log,unifiedLink}:{log?:Log;unifiedLink?:UnifiedLinkClient}={}){
 const planning=createPlanningBridge(),activity=createActivityBridge(),diagnostics=createDiagnostics(log);
 return {mcp:createPublicServer(createDispatch(planning,activity,diagnostics,unifiedLink?createUnifiedWorkspaceTools(unifiedLink):undefined)),admin:createAdminServer(activity,planning,diagnostics)};
}
export function startMcp(){
 const key=process.env.ACC_UNIFIED_BRIDGE_KEY;
 delete process.env.ACC_UNIFIED_BRIDGE_KEY;
 const {mcp,admin}=createLab({unifiedLink:key?createUnifiedLinkClient(key):undefined}),ports=readMcpPorts();
 mcp.listen(ports.mcp,LOOPBACK,()=>console.log('MCP http://127.0.0.1:'+localPort(mcp)+'/mcp'));
 admin.listen(ports.admin,LOOPBACK,()=>console.log('Local emitter http://127.0.0.1:'+localPort(admin)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)startMcp();
