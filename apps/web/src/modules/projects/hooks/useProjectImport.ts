import {useState,type FormEvent} from 'react';
import type {ProjectSummary} from '@agent/contracts';
import {importProject} from '../services/projects.service';
export function useProjectImport(onCreated:(project:ProjectSummary)=>void|Promise<void>){
 const [name,setName]=useState(''),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!file)return;setBusy(true);setError('');try{const project=await importProject(name,file);onCreated(project)}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}}
 return {name,setName,file,setFile,busy,error,save};
}
