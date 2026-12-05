export const repoOk=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(x)&&!x.endsWith('/.')&&!x.endsWith('/..');
export const branchOk=(x:unknown):x is string=>typeof x==='string'&&x.length<=250&&x.length>0&&!x.startsWith('-')&&!/[\x00-\x20~^:?*\[\\]/.test(x)&&!x.includes('..')&&!x.includes('@{')&&!x.endsWith('/')&&!x.endsWith('.');
export const shaOk=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
function fail(m:string):never{throw Error(m)}
export function chatUrl(raw:unknown):string{
 if(typeof raw!=='string'||raw.length>500)fail('URL de conversación inválida');
 const u=new URL(raw);
 if(u.origin!=='https://chatgpt.com'||u.username||u.password||u.search||u.hash||!/^\/(?:g\/g-[A-Za-z0-9_-]+\/)?c\/[A-Za-z0-9-]{10,100}\/?$/.test(u.pathname))fail('Usa la URL de una conversación de chatgpt.com');
 return u.origin+u.pathname.replace(/\/$/,'');
}

