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
import {createMultiClaimClient} from './modules/workspace/multi-claim-client.mjs';
import {createMultiAgentTools,type MultiAgentMcpOptions} from './modules/workspace/multi-agent-tools.mjs';
export function createLab({log=console.log,unifiedLink,unifiedExecution=false,multiAgent,multiPlanning}:{log?:Log;unifiedLink?:UnifiedLinkClient;unifiedExecution?:boolean;multiAgent?:MultiAgentMcpOptions;multiPlanning?:UnifiedLinkClient}={}){
 if(multiPlanning&&!multiAgent)throw Error('Multi-agent planning requires multi-agent mode');
 if(multiAgent&&(unifiedLink||unifiedExecution))throw Error('Choose one execution runtime');
 const multi=multiAgent?createMultiAgentTools(multiAgent):undefined;
 const planning=createPlanningBridge(),activity=createActivityBridge(),diagnostics=createDiagnostics(log);
 return {mcp:createPublicServer(createDispatch(planning,activity,diagnostics,unifiedLink?createUnifiedWorkspaceTools(unifiedLink,Date.now,unifiedExecution?activity:undefined):undefined,multi,multiPlanning?createUnifiedWorkspaceTools(multiPlanning):undefined)),admin:createAdminServer(activity,planning,diagnostics,multi)};
}
export function startMcp(){
 const key=process.env.ACC_UNIFIED_BRIDGE_KEY,unifiedExecution=process.env.ACC_UNIFIED_EXECUTION==='1';
 const multi=process.env.ACC_MULTI_AGENT==='1',bridgeKey=process.env.ACC_MULTI_BRIDGE_KEY,claimKey=process.env.ACC_MULTI_CLAIM_KEY;
 delete process.env.ACC_MULTI_AGENT;delete process.env.ACC_MULTI_BRIDGE_KEY;delete process.env.ACC_MULTI_CLAIM_KEY;
 if(multi&&(!bridgeKey||!claimKey||key||unifiedExecution||bridgeKey===claimKey))throw Error('Invalid multi-agent configuration');
 delete process.env.ACC_UNIFIED_BRIDGE_KEY;delete process.env.ACC_UNIFIED_EXECUTION;
 if(unifiedExecution&&!key)throw Error('Unified execution requires bridge key');
 const {mcp,admin}=createLab({unifiedLink:key?createUnifiedLinkClient(key):undefined,unifiedExecution,multiAgent:multi&&bridgeKey&&claimKey?{bridgeKey,commitClaim:createMultiClaimClient(claimKey)}:undefined,multiPlanning:multi&&claimKey?createUnifiedLinkClient(claimKey):undefined}),ports=readMcpPorts();
 mcp.listen(ports.mcp,LOOPBACK,()=>console.log('MCP http://127.0.0.1:'+localPort(mcp)+'/mcp'));
 admin.listen(ports.admin,LOOPBACK,()=>console.log('Local emitter http://127.0.0.1:'+localPort(admin)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)startMcp();
