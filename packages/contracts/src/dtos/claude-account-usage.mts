export interface ClaudeAccountQuota {usedPercent:number;resetText:string|null}
export interface ClaudeAccountSnapshot {observedAt:number;session:ClaudeAccountQuota;week:ClaudeAccountQuota}
export interface ClaudeAccountUsage {status:'fresh'|'stale'|'unavailable';snapshot:ClaudeAccountSnapshot|null}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
// Preserve the provider's explicit date, time and zone rather than infer a
// year or UTC offset from a human-formatted date near DST/year boundaries.
export function validQuotaResetText(v:unknown):v is string{
 if(typeof v!=='string'||v.length>100)return false;
 const m=/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ([1-9]|[12]\d|3[01]), (1[0-2]|[1-9])(?::[0-5]\d)?(?:am|pm) \(([A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*)\)$/.exec(v);
 if(!m)return false;
 try{new Intl.DateTimeFormat('en',{timeZone:m[4]});return true}catch{return false}
}
function quota(v:unknown):v is ClaudeAccountQuota{
 return record(v)&&exact(v,['usedPercent','resetText'])&&typeof v.usedPercent==='number'&&Number.isFinite(v.usedPercent)&&v.usedPercent>=0&&v.usedPercent<=100&&(v.resetText===null||validQuotaResetText(v.resetText));
}
export function validClaudeAccountUsage(v:unknown,now=Date.now()):v is ClaudeAccountUsage{
 if(!record(v)||!exact(v,['status','snapshot']))return false;
 if(v.status==='unavailable')return v.snapshot===null;
 if(v.status!=='fresh'&&v.status!=='stale')return false;
 const s=v.snapshot;
 return record(s)&&exact(s,['observedAt','session','week'])&&typeof s.observedAt==='number'&&Number.isSafeInteger(s.observedAt)&&s.observedAt>0&&s.observedAt<=now+60000&&quota(s.session)&&quota(s.week);
}
