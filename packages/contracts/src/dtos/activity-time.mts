// Elapsed controller time, not summed agent time or human labor. Each launch
// has at most one claimed execution of an activity. Never bridge launch gaps.
export const activityTimeStageStart='[ACC] Tiempo de candidato paralelo v1 | inicio';
export const activityTimeStageEndPrefix='[ACC] Tiempo de candidato paralelo v1 | fin | ms=';
export const activityTimeStart='[ACC] Tiempo de actividad v1 | inicio';
export const activityTimeEndPrefix='[ACC] Tiempo de actividad v1 | fin | ms=';
export interface ActivityTiming {
 activityId:string;
 elapsedMs:number|null;
 incompleteAttempts:number;
 open?:{launchId:string;startedAt:number;stage?:true};
}
export interface ActivityTimeRow {activityId:string|null;launchId:string;at:number;message:string}
type Attempt={launchId:string;legacyStart?:number;start?:number;end?:number;elapsed?:number;invalid?:boolean;stageStart?:number;stageElapsed?:number;stageInvalid?:boolean};
const durationValid=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=7*86400000;
export function summarizeActivityTime(rows:readonly ActivityTimeRow[]):ActivityTiming[]{
 const activities=new Map<string,Map<string,Attempt>>();
 for(const row of rows){
  if(!row.activityId||!row.launchId||!Number.isSafeInteger(row.at)||row.at<=0)continue;
  const m=row.message,isLegacyStart=/^\[ACC\] Actividad [a-zA-Z0-9_.-]{1,80} · desarrollo autorizado$/.test(m);
  const isLegacyEnd=/^\[Git\] Push completado · [a-f0-9]{7}$/.test(m)||/^\[ACC\] Commit [a-f0-9]{7} publicado; esperando verificación$/.test(m)||m.startsWith('[ACC] Detenido en local implementation and validation · ');
  const isStart=m===activityTimeStart,finish=/^\[ACC\] Tiempo de actividad v1 \| fin \| ms=(\d{1,9})$/.exec(m);
  const stageStart=m===activityTimeStageStart,stageFinish=/^\[ACC\] Tiempo de candidato paralelo v1 \| fin \| ms=(\d{1,9})$/.exec(m);
  if(!isLegacyStart&&!isLegacyEnd&&!isStart&&!finish&&!stageStart&&!stageFinish)continue;
  let launches=activities.get(row.activityId);if(!launches){launches=new Map();activities.set(row.activityId,launches)}
  let a=launches.get(row.launchId);if(!a){a={launchId:row.launchId};launches.set(row.launchId,a)}
  if(stageStart){if(a.stageStart!==undefined)a.stageInvalid=true;else a.stageStart=row.at;}
  if(stageFinish){const n=Number(stageFinish[1]);if(!durationValid(n)||a.stageElapsed!==undefined)a.stageInvalid=true;else a.stageElapsed=n;}
  if(isLegacyStart){if(a.legacyStart!==undefined)a.invalid=true;else a.legacyStart=row.at}
  if(isStart){if(a.start!==undefined)a.invalid=true;else a.start=row.at}
  if(isLegacyEnd)a.end=Math.min(a.end??row.at,row.at);
  if(finish){const n=Number(finish[1]);if(!durationValid(n)||a.elapsed!==undefined)a.invalid=true;else a.elapsed=n;}
 }
 return [...activities].map(([activityId,launches])=>{
  let elapsedMs:number|null=null,incompleteAttempts=0,open:ActivityTiming['open'];
  for(const a of launches.values()){
   const staged=a.stageStart!==undefined||a.stageElapsed!==undefined||a.stageInvalid;
   if(staged){if(!a.stageInvalid&&a.stageElapsed!==undefined)elapsedMs=(elapsedMs??0)+a.stageElapsed;else {incompleteAttempts++;if(!a.stageInvalid&&a.stageStart!==undefined&&a.start===undefined&&(!open||a.stageStart>open.startedAt))open={launchId:a.launchId,startedAt:a.stageStart,stage:true};}}
   const start=a.start??(!staged?a.legacyStart:undefined);
   if(staged&&a.start===undefined&&a.elapsed===undefined)continue;
   // New measurements survive missing start events. Historical timestamps
   // only yield a duration when both observed boundaries exist in one launch.
   const historical=!staged&&a.start===undefined&&a.end!==undefined&&start!==undefined?a.end-start:undefined;
   const elapsed=a.elapsed??historical;
   if(!a.invalid&&elapsed!==undefined&&durationValid(elapsed)){elapsedMs=(elapsedMs??0)+elapsed;continue}
   incompleteAttempts++;
   if(!a.invalid&&start!==undefined&&a.end===undefined&&(!open||start>open.startedAt))open={launchId:a.launchId,startedAt:start};
  }
  return {activityId,elapsedMs,incompleteAttempts,...(open?{open}:{})};
 });
}
