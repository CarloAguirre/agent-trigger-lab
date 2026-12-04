const session=location.hash.slice(1)||sessionStorage.getItem('agent-control-session')||'';
if(/^[a-f0-9]{64}$/.test(session)){sessionStorage.setItem('agent-control-session',session);history.replaceState(null,'',location.pathname);}
export async function api(path,data){
 const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+session,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const j=await r.json();if(!r.ok)throw Error(j.error||'HTTP '+r.status);return j;
}
export const hh=x=>Number(x||0).toLocaleString('es-CL',{maximumFractionDigits:2});
export async function readWorkbook(file){
 if(!file||!file.name.toLowerCase().endsWith('.xlsx')||file.size>8*1024*1024)throw Error('Selecciona un XLSX de hasta 8 MB');
 const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);
}
