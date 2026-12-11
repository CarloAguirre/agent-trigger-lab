// Verify actual endpoint, not just source checkout or a process-start log.
export async function verifyUnifiedRuntime(rpc){
 const list=await rpc('tools/list'),tools=list?.tools;
 const uri='ui://widget/agent-control-execution-v81-r9-inline.html';
 if(!Array.isArray(tools))throw Error('Invalid MCP catalog');
 const find=n=>tools.find(t=>t.name===n);
 for(const n of ['open_project_workspace_v81','resume_unified_execution_v81']){const t=find(n);if(t?._meta?.ui?.resourceUri!==uri||t?._meta?.['openai/ui']?.entrypoints?.length)throw Error('Incompatible opener');}
 for(const n of ['get_unified_workspace_status_v81','claim_unified_panel_activity_v81','stop_unified_execution_v81'])if(JSON.stringify(find(n)?._meta?.ui?.visibility)!=='["app"]')throw Error('Incompatible private catalog');
 const response=await rpc('resources/read',{uri}),resource=response?.contents?.[0];
 const modes=resource?._meta?.['openai/ui'];
 if(JSON.stringify(modes?.availableDisplayModes)!=='["inline"]'||modes?.preferredDisplayMode!=='inline')throw Error('Incompatible display mode');
 if(resource?.uri!==uri||typeof resource.text!=='string'||!resource.text.includes('Ejecución en conversación · v8.2 · r9')||!resource.text.includes('PANEL_READY')||!resource.text.includes('ENCARGO DE DESARROLLO ACC')||!resource.text.includes('The composer is unavailable')||!resource.text.includes('COMPOSER_RECHECK_FAILED'))throw Error('Incompatible execution resource');
}
