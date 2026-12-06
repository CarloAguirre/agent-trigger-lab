import React from 'react';
import type {ProjectDetail as ProjectModel} from '@agent/contracts';
import type {ProjectPlanner} from '../../planning';
import type {RunnerView} from '../../orchestration';
import {activityExecution} from '../../orchestration';
import {roadmapActivity} from '../../planning';
import {Icon,Empty} from '../../../shared/components';
import {hh} from '../../../shared/utils/format-hours';
import {useProjectRoadmap} from '../hooks/useProjectRoadmap';
import {Activity} from './Activity';
import {WebActivityDetail} from './WebActivityDetail';
type RoadmapProps={project:ProjectModel;planner:ProjectPlanner;runner:RunnerView};
export function Roadmap({project:p,planner,runner}:RoadmapProps){
 const {filter,setFilter,query,setQuery,expanded,setExpanded,activity,setActivity,q,filtered}=useProjectRoadmap(p);
 return <><div className="callout">Actividades del proyecto · {planner.state?.plan&&planner.current?'Planificación técnica incorporada a las actividades.':'Pendientes de inicio.'} {runner.state?'Ejecución por actividades.':'Las actividades se ejecutarán por dependencias.'}</div><div className="project-filters"><div className="actions">{([['development','Desarrollo'],['external','Otros equipos'],['all','Todas']] as const).map(([k,v])=><button key={k} className={filter===k?'primary':'secondary'} onClick={()=>setFilter(k)}>{v}</button>)}</div><input aria-label="Buscar actividades" className="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar WBS, actividad o perfil…"/></div><p className="muted result-count">{filtered.length} de {p.activities.length} actividades</p>
 {p.stages.map(s=>{const rows=filtered.filter(a=>a.stage===s.code);if(!rows.length)return null;const open=expanded.has(s.code)||!!q;return <section className="panel stage-panel" key={s.code}><button className="stage-toggle" aria-expanded={open} onClick={()=>setExpanded(prev=>{const n=new Set(prev);n.has(s.code)?n.delete(s.code):n.add(s.code);return n})}><span className={'stage-chevron '+(open?'rotated':'')}><Icon name="chevron"/></span><span><strong>{s.title||s.code}</strong><small>{s.code} · {s.start===null?'Sin semana declarada':'S'+String(s.start).padStart(2,'0')+'–S'+String(s.end).padStart(2,'0')}</small></span><span className="stage-stats">{rows.length} actividades · {hh(rows.reduce((n,a)=>n+a.hours,0))} HH</span></button>{open&&<div>{rows.map(a=><Activity key={a.id} a={a} onOpen={setActivity} planning={activityExecution(a,roadmapActivity(a,planner.state,planner.current),runner.state)}/>)}</div>}</section>})}
 {!filtered.length&&<Empty title="Sin actividades coincidentes">Cambia el filtro o la búsqueda.</Empty>}
 {activity&&<WebActivityDetail activity={activity} planner={planner} runner={runner} onClose={()=>setActivity(null)}/>}</>
}
