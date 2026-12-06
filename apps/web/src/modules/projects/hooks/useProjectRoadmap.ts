import {useState} from 'react';
import type {Activity as ProjectActivity,ProjectDetail as ProjectModel} from '@agent/contracts';
export function useProjectRoadmap(p:ProjectModel){
 const [filter,setFilter]=useState<'development'|'external'|'all'>('development'),[query,setQuery]=useState(''),[expanded,setExpanded]=useState(()=>new Set([p.stages.find(s=>p.activities.some(a=>a.stage===s.code&&a.scope==='DEVELOPMENT'))?.code])),[activity,setActivity]=useState<ProjectActivity|null>(null);
 const q=query.toLowerCase();const filtered=p.activities.filter(a=>(filter==='all'||(filter==='development'?a.scope==='DEVELOPMENT':a.scope==='EXTERNAL'))&&[a.wbs,a.title,a.role,a.description,a.module].join(' ').toLowerCase().includes(q));
 return {filter,setFilter,query,setQuery,expanded,setExpanded,activity,setActivity,q,filtered};
}
