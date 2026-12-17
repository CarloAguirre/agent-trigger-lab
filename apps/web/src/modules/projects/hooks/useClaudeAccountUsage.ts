import {useEffect,useState,useCallback,useRef} from 'react';
import {validClaudeAccountUsage,type ClaudeAccountUsage} from '@agent/contracts';
import {readClaudeAccountUsage} from '../services/activity-log.service';
export function useClaudeAccountUsage(){
 const [data,setData]=useState<ClaudeAccountUsage|null>(null),[loading,setLoading]=useState(true);
 const refresh=useRef<()=>void>(()=>{});
 useEffect(()=>{
  let disposed=false,pending=false;
  async function poll(){
   if(pending||disposed)return;pending=true;setLoading(true);
   try{
    const next=await readClaudeAccountUsage();if(!validClaudeAccountUsage(next))throw Error('Invalid quota');
    if(!disposed)setData(previous=>next.snapshot?next:previous?.snapshot?{status:'stale',snapshot:previous.snapshot}:next);
   }catch{if(!disposed)setData(previous=>previous?.snapshot?{status:'stale',snapshot:previous.snapshot}:{status:'unavailable',snapshot:null})}
   finally{pending=false;if(!disposed)setLoading(false)}
  }
  refresh.current=()=>{void poll()};void poll();
  const timer=setInterval(()=>{if(!document.hidden)void poll()},60000);
  return ()=>{disposed=true;clearInterval(timer);refresh.current=()=>{}};
 },[]);
 const reload=useCallback(()=>refresh.current(),[]);
 return {data,loading,reload};
}
