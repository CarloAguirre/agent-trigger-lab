import type {ProjectSummary,ProjectDetail} from '@agent/contracts';
import {ProjectImport,ProjectList,ProjectDetail as Detail} from '../src/Projects';
import type {WorkspaceView,WorkspaceDetails} from '../src/workspace-roadmap';
export function projectsTypes(items:ProjectSummary[],project:ProjectDetail,view:WorkspaceView,details:WorkspaceDetails){
 const render:Window['renderWorkspaceRoadmap']=(v,d)=>{};
 // @ts-expect-error detail projections use string activity IDs
 const invalid:WorkspaceView['activities'][number]['id']=1;
 return <><ProjectImport onClose={()=>{}} onCreated={p=>{p.metrics.development}}/><ProjectList items={items} onOpen={id=>{id.toUpperCase()}} onNew={()=>{}}/><Detail project={project} onBack={()=>{}}/></>;
}
