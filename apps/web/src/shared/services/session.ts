const KEY='agent-control-session';
const valid=(s:string)=>/^[a-f0-9]{64}$/.test(s);
let session=location.hash.slice(1)||sessionStorage.getItem(KEY)||'';
if(valid(session)){sessionStorage.setItem(KEY,session);if(location.hash)history.replaceState(null,'',location.pathname);}
else session='';
export function hasSession(){return valid(session)}
export function setSession(token:string){if(!valid(token))throw Error('El código de sesión debe contener 64 caracteres hexadecimales');session=token;sessionStorage.setItem(KEY,token)}
export function clearSession(){session='';sessionStorage.removeItem(KEY)}
export function sessionToken():string{return session}
