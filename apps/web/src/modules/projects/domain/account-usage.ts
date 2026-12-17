// Explicitly operator-entered account snapshot, never project billing.
export type AccountUsage={schema:1;mode:'subscription'|'api'|'unknown';monthlyUsd:number|null;sessionPercent:number|null;weeklyPercent:number|null;observedAt:number};
const bounded=(n:unknown,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max;
export function validAccountUsage(v:unknown):v is AccountUsage{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const x=v as Record<string,unknown>;
 return Object.keys(x).sort().join(',')==='mode,monthlyUsd,observedAt,schema,sessionPercent,weeklyPercent'&&x.schema===1&&['subscription','api','unknown'].includes(String(x.mode))&&
 (x.monthlyUsd===null||x.mode==='subscription'&&bounded(x.monthlyUsd,100000))&&
 (x.sessionPercent===null||bounded(x.sessionPercent,100))&&(x.weeklyPercent===null||bounded(x.weeklyPercent,100))&&
 typeof x.observedAt==='number'&&Number.isSafeInteger(x.observedAt)&&x.observedAt>0&&x.observedAt<=Date.now()+60000;
}
export const accountUsageKey='acc.claude.account-observation.v1';
export function readAccountUsage(storage:Pick<Storage,'getItem'>):AccountUsage|null{
 try{const raw=storage.getItem(accountUsageKey);if(!raw)return null;const data:unknown=JSON.parse(raw);return validAccountUsage(data)?data:null}catch{return null}
}
export function saveAccountUsage(storage:Pick<Storage,'setItem'>,data:AccountUsage){
 if(!validAccountUsage(data))throw Error('Invalid account observation');
 storage.setItem(accountUsageKey,JSON.stringify(data));
}

// Quota-only display. Preserve historical v1 storage, but never display or
// infer prices from it. A reset time is optional and explicitly entered.
export interface QuotaObservation {
 schema:2;sessionPercent:number|null;weeklyPercent:number|null;
 observedAt:number;sessionResetAt:number|null;weeklyResetAt:number|null;
}
export const quotaObservationKey='acc.claude.quota-observation.v2';
export function validQuotaObservation(v:unknown):v is QuotaObservation{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const x=v as Record<string,unknown>;
 if(Object.keys(x).sort().join(',')!=='observedAt,schema,sessionPercent,sessionResetAt,weeklyPercent,weeklyResetAt'||x.schema!==2||typeof x.observedAt!=='number'||!Number.isSafeInteger(x.observedAt)||x.observedAt<=0||x.observedAt>Date.now()+60000)return false;
 const at=x.observedAt;
 return (x.sessionPercent===null||bounded(x.sessionPercent,100))&&(x.weeklyPercent===null||bounded(x.weeklyPercent,100))&&
 [x.sessionResetAt,x.weeklyResetAt].every(n=>n===null||typeof n==='number'&&Number.isSafeInteger(n)&&n>at&&n<=at+8*86400000);
}
export function readQuotaObservation(storage:Pick<Storage,'getItem'>):QuotaObservation|null{
 try{
  const raw=storage.getItem(quotaObservationKey);
  if(raw!==null){const value:unknown=JSON.parse(raw);return validQuotaObservation(value)?value:null}
  const legacy=readAccountUsage(storage);
  return legacy?{schema:2,sessionPercent:legacy.sessionPercent,weeklyPercent:legacy.weeklyPercent,observedAt:legacy.observedAt,sessionResetAt:null,weeklyResetAt:null}:null;
 }catch{return null}
}
export function saveQuotaObservation(storage:Pick<Storage,'setItem'>,value:QuotaObservation){
 if(!validQuotaObservation(value))throw Error('Invalid quota observation');
 storage.setItem(quotaObservationKey,JSON.stringify(value));
}
