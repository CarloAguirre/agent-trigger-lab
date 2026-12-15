import {useEffect,useState} from 'react';
import {localCdEnabled} from '../../../config/unified-preview';
import {getLocalCdStatus,type LocalCdStatus} from '../services/local-cd.service';
export function useLocalCdStatus(repository?:string,required=localCdEnabled,mode:'DESKTOP'|'CLAUDE'='DESKTOP'){
 const [status,setStatus]=useState<LocalCdStatus|null>(null);
 useEffect(()=>{
  if(!localCdEnabled)return;
  let live=true,busy=false;
  async function poll(){if(busy)return;busy=true;try{const result=await getLocalCdStatus();if(live)setStatus(result)}catch{if(live)setStatus(null)}finally{busy=false}}
  void poll();const timer=setInterval(()=>{void poll()},3000);
  return()=>{live=false;clearInterval(timer)};
 },[]);
 const connected=!!status?.connected&&!!repository&&status.repository===repository&&(mode==='CLAUDE'?status.mode==='CLAUDE':status.mode!=='CLAUDE');
 return {enabled:required,connected,ready:!required||connected&&!status?.busy,repository:status?.repository??null};
}
