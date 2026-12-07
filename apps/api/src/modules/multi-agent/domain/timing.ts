import type {MultiExecutionSnapshot,MultiLease} from '@agent/contracts';
export const MAX_VERIFICATION_MS=45*60*1000;
export const MAX_STAGE_MS=10*60*1000;
/** The model grant's expiresAt is immutable. Only a persisted PR_OPEN
 * transition can create a later supervisor-only validation deadline. */
export function leaseDeadline(s:MultiExecutionSnapshot,l:MultiLease):number{
 const event=s.audit.find(e=>e.action==='PR_OPEN'&&e.leaseId===l.leaseId&&e.activityId===l.activityId);
 return event?.verificationDeadline??l.expiresAt;
}
export function allLeasesLive(s:MultiExecutionSnapshot,now:number){
 return s.leases.every(l=>now<leaseDeadline(s,l));
}
export function validVerificationDeadline(at:number,value:unknown):value is number{
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>at&&value-at<=MAX_VERIFICATION_MS;
}
