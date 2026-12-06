import React from 'react';
import {Heading,Panel,Metric,Icon,Empty} from '../shared/components';
import {ProjectImport,ProjectList,ProjectDetail} from '../modules/projects';
import {TaskTable} from '../modules/legacy';
import {useAppWorkspace} from './hooks/useAppWorkspace';
import {Sidebar} from './layouts/Sidebar';
import {Topbar} from './layouts/Topbar';
export function App(){
 const {view,projects,tasks,project,newProject,setNewProject,loading,error,notice,setNotice,online,theme,setTheme,refresh,open,nav,created}=useAppWorkspace();
 const complete=tasks.filter(t=>t.phase==='COMPLETED').length;
 return <div className="shell"><Sidebar view={view} projectCount={projects.length} online={online} nav={nav}/><main><Topbar view={view} project={project} theme={theme} setTheme={setTheme} loading={loading} refresh={refresh} onNew={()=>setNewProject(true)}/>
 {error&&<div className="react-notice error" role="alert">{error}</div>}{notice&&<div className="react-notice" role="status">{notice}<button className="quiet" onClick={()=>setNotice('')}>×</button></div>}
 <div className="content">{view==='projects'?(project?<ProjectDetail key={project.id} project={project} onBack={()=>nav('projects')}/>:<ProjectList items={projects} onOpen={open} onNew={()=>setNewProject(true)}/>):view==='overview'?<><Heading title="Resumen del workspace" subtitle="Proyectos, planificación y estado histórico del laboratorio."/><div className="metrics"><Metric label="Proyectos" value={projects.length} caption="Importados"/><Metric label="Actividades de desarrollo" value={projects.reduce((n,p)=>n+p.metrics.development,0)} caption="EDT de origen"/><Metric label="Reparaciones completadas" value={complete} caption="Histórico local"/><Metric label="Agentes activos" value="0" caption="Runner pendiente"/></div><Panel title="Proyectos recientes"><div className="panel-body">{projects.length?projects.slice(0,5).map(p=><div className="integration-row" key={p.id}><button className="task-link" onClick={()=>open(p.id)}>{p.name}</button><span className="muted">{p.metrics.development} actividades</span></div>):<Empty title="Sin proyectos">Importa una EDT.</Empty>}</div></Panel><Panel title="Tareas recientes"><TaskTable tasks={tasks}/></Panel></>:<><Heading title="Tareas de laboratorio" subtitle="Consulta del historial. Las operaciones supervisadas se conservan en el panel validado."><a className="primary" href="/legacy">Abrir panel de reparación <Icon name="arrow" size={14}/></a></Heading><Panel title="Histórico de rectificaciones"><TaskTable tasks={tasks}/></Panel></>}</div><footer>Agent Trigger Lab <span>·</span> React workspace <span>·</span> Local only</footer></main>{newProject&&<ProjectImport onClose={()=>setNewProject(false)} onCreated={created}/>}</div>
}
