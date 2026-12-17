import {useEffect,useState} from 'react';
import type {ClaudeUsageReport} from '@agent/contracts';
import {readClaudeUsage} from '../services/activity-log.service';
export function useClaudeUsage(projectId:string,refreshMs=2500,enabled=true){
 const [report,setReport]=useState<ClaudeUsageReport|null>(null),[error,setError]=useState(false);
 useEffect(()=>{let disposed=false,timer:ReturnType<typeof setTimeout>;setReport(null);setError(false);if(!enabled)return;
  async function poll(){try{const data=await readClaudeUsage(projectId);if(!disposed){setReport(data);setError(false)}}catch{if(!disposed)setError(true)}finally{if(!disposed)timer=setTimeout(()=>{void poll()},refreshMs)}}
  void poll();return ()=>{disposed=true;clearTimeout(timer)};
 },[projectId,refreshMs,enabled]);
 return {report,error};
}
