// Verify actual endpoint, not just source checkout or a process-start log.
export async function verifyUnifiedRuntime(rpc){
 const list=await rpc('tools/list'),tools=list?.tools;
 const uri='ui://widget/agent-control-execution-v81-r6.html';
 if(!Array.isArray(tools))throw Error('Invalid MCP catalog');
 const find=n=>tools.find(t=>t.name===n);
 for(const n of ['open_project_workspace_v81','resume_unified_execution_v81'])if(find(n)?._meta?.ui?.resourceUri!==uri)throw Error('Incompatible opener');
 for(const n of ['get_unified_workspace_status_v81','claim_unified_panel_activity_v81','stop_unified_execution_v81'])if(JSON.stringify(find(n)?._meta?.ui?.visibility)!=='["app"]')throw Error('Incompatible private catalog');
 const response=await rpc('resources/read',{uri}),resource=response?.contents?.[0];
 if(resource?.uri!==uri||typeof resource.text!=='string'||!resource.text.includes('Workspace Desktop · v8.2 · r6')||!resource.text.includes('PANEL_READY')||!resource.text.includes('ENCARGO DE DESARROLLO ACC'))throw Error('Incompatible execution resource');
}
