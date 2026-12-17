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
