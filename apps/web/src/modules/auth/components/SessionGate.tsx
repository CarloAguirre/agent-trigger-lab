import React,{type ReactNode} from 'react';
import {useLocalSession} from '../hooks/useLocalSession';
export function SessionGate({children}:{children:ReactNode}){
 const {ready,code,setCode,error,busy,login}=useLocalSession();
 if(ready)return <>{children}</>;
 return <main className="session-screen"><section className="panel session-card"><div className="brand"><span className="brand-mark">A.</span><span>Agent<span className="brand-sub">Control Center</span></span></div><h1>Conectar sesión local</h1><p className="muted">Introduce el código que aparece en la terminal de la API. No es una credencial de ChatGPT ni de GitHub.</p><form onSubmit={login}><label className="field">Código de sesión<input type="password" autoComplete="off" required value={code} onChange={e=>setCode(e.target.value)}/></label>{error&&<p role="alert" className="inline-error">{error}</p>}<button className="primary" disabled={busy||!code.trim()}>{busy?'Comprobando…':'Conectar'}</button></form></section></main>
}
