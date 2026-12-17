import type {ActivityTiming} from '@agent/contracts';
export interface ActivityHours {actual:number|null;partial:boolean;live:boolean;tone:'good'|'warn'|'bad'|'info'|''}
export function activityHours(estimated:number,timing:ActivityTiming|undefined,completed:boolean,activeLaunchId:string|undefined,truncated=false,now=Date.now()):ActivityHours{
 let elapsed=timing?.elapsedMs??null,incomplete=timing?.incompleteAttempts??0,live=false;
 if(!completed&&activeLaunchId&&timing?.open?.launchId===activeLaunchId&&now>=timing.open.startedAt){
  elapsed=(elapsed??0)+(now-timing.open.startedAt);incomplete=Math.max(0,incomplete-1);live=true;
 }
 const actual=elapsed===null?null:elapsed/3600000,partial=truncated||incomplete>0;
 const tone=actual===null?'':actual>estimated?'bad':completed&&!partial?'good':partial||actual>=estimated*.8?'warn':live?'info':'';
 return {actual,partial,live,tone};
}
