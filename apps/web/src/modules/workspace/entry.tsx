import React from 'react';
import {createRoot,type Root} from 'react-dom/client';
import type {WorkspaceView,WorkspaceDetails} from './types';
import {Roadmap} from './components/Roadmap';
import {createWorkspaceSnapshots} from './domain/snapshots';
declare global {interface Window {renderWorkspaceRoadmap:(view:WorkspaceView,details?:WorkspaceDetails|null)=>void}}
let root:Root|null=null;
const snapshots=createWorkspaceSnapshots();
window.renderWorkspaceRoadmap=(view,details)=>{
 const {key,snapshot}=snapshots.update(view,details);
 if(!root){const mount=document.getElementById('roadmap');if(!mount)throw Error('Workspace roadmap mount missing');root=createRoot(mount);}
 root.render(<Roadmap key={key} view={view} details={snapshot}/>);
};
