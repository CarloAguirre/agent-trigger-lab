import {useEffect,useState,useRef} from 'react';
import type {ProjectSummary,ProjectDetail as ProjectModel} from '@agent/contracts';
import type {View,Theme} from '../types';
import type {LegacyTaskSummary} from '../../modules/legacy/types';
import {listProjects,getProject} from '../../modules/projects/services';
import {listLegacyTasks} from '../../modules/legacy/services';
const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error);
export function useAppWorkspace(){
 const [view,setView]=useState<View>('projects'),[projects,setProjects]=useState<ProjectSummary[]>([]),[tasks,setTasks]=useState<LegacyTaskSummary[]>([]),[project,setProject]=useState<ProjectModel|null>(null),[newProject,setNewProject]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[online,setOnline]=useState(false),[theme,setTheme]=useState<Theme>(()=>localStorage.getItem('agent-control-theme')==='light'?'light':'dark');const seq=useRef(0);
 useEffect(()=>{document.documentElement.classList.toggle('light',theme==='light');localStorage.setItem('agent-control-theme',theme)},[theme]);
 async function refresh(id:string|undefined=project?.id){const request=++seq.current;setLoading(true);setError('');try{const [p,t,d]=await Promise.all([listProjects(),listLegacyTasks(),id?getProject(id):Promise.resolve(null)]);if(request!==seq.current)return;setProjects(p.projects);setTasks(t.tasks);setOnline(true);if(d)setProject(d)}catch(e){if(request===seq.current){setOnline(false);setError(errorMessage(e)+' · Comprueba que la API local esté iniciada.')}}finally{if(request===seq.current)setLoading(false)}}
 useEffect(()=>{refresh()},[]);
 async function open(id:string){const request=++seq.current;setLoading(true);setError('');try{const d=await getProject(id);if(request!==seq.current)return;setProject(d);setView('projects');window.scrollTo(0,0)}catch(e){if(request===seq.current)setError(errorMessage(e))}finally{if(request===seq.current)setLoading(false)}}
 function nav(v:View){++seq.current;setView(v);setProject(null);setLoading(false);setNotice('')}
 async function created(p:ProjectSummary){setNewProject(false);setView('projects');setNotice('EDT importada correctamente.');await refresh(p.id)}
 return {view,projects,tasks,project,newProject,setNewProject,loading,error,notice,setNotice,online,theme,setTheme,refresh,open,nav,created};
}
