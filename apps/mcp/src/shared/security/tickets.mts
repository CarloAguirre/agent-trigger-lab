import {createHash,timingSafeEqual} from 'node:crypto';
export type Dict=Record<string,unknown>;
export const record=(value:unknown):Dict=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Dict:{};
export const exact=(value:unknown,keys:readonly string[]):value is Dict=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
export const hex=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
export const digest=(value:string):Buffer=>createHash('sha256').update(value).digest();
export const matchesTicket=(value:unknown,key:Buffer|undefined):boolean=>hex(value)&&!!key&&timingSafeEqual(digest(value),key);
