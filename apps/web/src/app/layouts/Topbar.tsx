import React from 'react';
import type {ProjectDetail} from '@agent/contracts';
import type {View,Theme} from '../types';
import {Icon} from '../../shared/components';
export function Topbar({view,project,theme,setTheme,loading,refresh,onNew}:{view:View;project:ProjectDetail|null;theme:Theme;setTheme:(theme:Theme)=>void;loading:boolean;refresh:()=>Promise<void>;onNew:()=>void}){
 return <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>{project?.name||({projects:'Proyectos',overview:'Resumen',tasks:'Tareas'}[view])}</strong></div><div className="toolbar"><button className="quiet" aria-label="Cambiar tema" onClick={()=>setTheme(theme==='light'?'dark':'light')}><Icon name="moon"/></button><button className="secondary" disabled={loading} onClick={()=>refresh()}><Icon name="refresh" size={15}/>{loading?'Cargando…':'Actualizar'}</button><button className="primary" onClick={onNew}>+ Nuevo proyecto</button></div></header>;
}
