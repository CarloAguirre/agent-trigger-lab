// Track real promises, not only IDs. Closing invalidates the generation before
// draining any remote operation that was already dispatched.
export function createDrain(){
 const pending=new Set<Promise<unknown>>();
 function track<T>(p:Promise<T>):Promise<T>{pending.add(p);void p.then(()=>pending.delete(p),()=>pending.delete(p));return p}
 async function wait(){while(pending.size)await Promise.allSettled([...pending])}
 return {track,wait};
}
