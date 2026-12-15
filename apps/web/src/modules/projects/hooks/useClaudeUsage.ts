import {useEffect,useState} from 'react';
import type {ClaudeUsageReport} from '@agent/contracts';
import {readClaudeUsage} from '../services/activity-log.service';
export function useClaudeUsage(projectId:string){
 const [report,setReport]=useState<ClaudeUsageReport|null>(null),[error,setError]=useState(false);
 useEffect(()=>{let disposed=false,timer:ReturnType<typeof setTimeout>;setReport(null);setError(false);
  async function poll(){try{const data=await readClaudeUsage(projectId);if(!disposed){setReport(data);setError(false)}}catch{if(!disposed)setError(true)}finally{if(!disposed)timer=setTimeout(()=>{void poll()},2500)}}
  void poll();return ()=>{disposed=true;clearTimeout(timer)};
 },[projectId]);
 return {report,error};
}
