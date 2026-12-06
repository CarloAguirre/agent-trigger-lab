export type Dict=Record<string,unknown>;
export const exact=(o:unknown,keys:readonly string[]):o is Dict=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export const boundedString=(v:unknown,max=100000):v is string=>typeof v==='string'&&v.length<=max;
export const hex64=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
export const mode=(v:unknown):boolean=>typeof v==='string'&&['AGENT','MIXED','HUMAN','EXTERNAL'].includes(v);
export const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
export const boundedList=(v:unknown,max:number,count:number):v is string[]=>Array.isArray(v)&&v.length<=count&&v.every((x:unknown)=>boundedString(x,max));
