import {useEffect,useState} from 'react';
import {readActivityLog,type ActivityLogRow} from '../services/activity-log.service';
export type {ActivityLogRow} from '../services/activity-log.service';
export function useActivityLog(projectId:string,activityId:string|null|undefined,launchId?:string){
 const [rows,setRows]=useState<ActivityLogRow[]>([]),[error,setError]=useState(false),[loading,setLoading]=useState(true);
 useEffect(()=>{let disposed=false,cursor=0,timer:ReturnType<typeof setTimeout>;setRows([]);setLoading(true);setError(false);
  async function poll(){try{const data=await readActivityLog(projectId,activityId,cursor,launchId);if(disposed)return;
   if(!Array.isArray(data.events)||!Number.isSafeInteger(data.cursor)||data.cursor<cursor)throw Error('Invalid log response');
   cursor=data.cursor;if(data.events.length)setRows(prev=>[...prev,...data.events]);setError(false);
  }catch{if(!disposed)setError(true)}finally{if(!disposed){setLoading(false);timer=setTimeout(()=>{void poll()},1500)}}}
  void poll();return ()=>{disposed=true;clearTimeout(timer)};
 },[projectId,activityId,launchId]);
 return {rows,error,loading};
}
