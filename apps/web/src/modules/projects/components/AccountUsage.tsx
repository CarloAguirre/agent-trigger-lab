import React,{useState} from 'react';
import {readAccountUsage,saveAccountUsage,type AccountUsage as Snapshot} from '../domain/account-usage';
const usd=(n:number)=>'US$ '+n.toLocaleString('es-CL',{minimumFractionDigits:2,maximumFractionDigits:2});
const percent=(n:number|null)=>n===null?'Sin dato':n.toLocaleString('es-CL',{maximumFractionDigits:2})+'%';
function read(){try{return readAccountUsage(window.localStorage)}catch{return null}}
export function AccountUsage(){
 const [saved,setSaved]=useState<Snapshot|null>(read);
 const [mode,setMode]=useState<Snapshot['mode']>(saved?.mode??'unknown');
 const [monthly,setMonthly]=useState(saved?.monthlyUsd?.toString()??'');
 const [session,setSession]=useState(saved?.sessionPercent?.toString()??'');
 const [week,setWeek]=useState(saved?.weeklyPercent?.toString()??'');
 const [error,setError]=useState(false);
 const [open,setOpen]=useState(false);
 const value=(s:string)=>s.trim()===''?null:Number(s);
 function save(e:React.FormEvent){e.preventDefault();try{
  const next:Snapshot={schema:1,mode,monthlyUsd:mode==='subscription'?value(monthly):null,sessionPercent:value(session),weeklyPercent:value(week),observedAt:Date.now()};
  saveAccountUsage(window.localStorage,next);setSaved(next);setError(false);setOpen(false);
 }catch{setError(true)}}
 const quota=(label:string,n:number|null)=><div><span>{label}: <strong>{percent(n)}</strong></span>{n!==null&&<progress aria-label={label} max={100} value={n} style={{width:'100%'}}/>}</div>;
 return <section style={{marginBottom:16}} aria-label="Cuenta de Claude">
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><div><strong>{saved?.mode==='subscription'?'Claude · Suscripción':saved?.mode==='api'?'Claude · API':'Modalidad de Claude sin registrar'}</strong><p className="muted">{saved?.mode==='subscription'?(saved.monthlyUsd===null?'Plan mensual sin dato':usd(saved.monthlyUsd)+' mensuales · importe declarado'):'Sin acceso a facturación del proveedor.'}</p></div><button className="secondary" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Cerrar':'Actualizar datos de cuenta'}</button></div>
  {saved&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:16}}>{quota('Ventana de 5 horas',saved.sessionPercent)}{quota('Cuota semanal',saved.weeklyPercent)}</div>}
  <p className="muted">{saved?'Observación manual: '+new Date(saved.observedAt).toLocaleString('es-CL')+' · cuota de la cuenta, no atribuible al proyecto.':'Cuotas de cuenta no disponibles automáticamente. Puedes registrar una medición de Claude.'}</p>
  {open&&<form onSubmit={save} style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'end'}}>
   <label>Modalidad <select value={mode} onChange={e=>setMode(e.target.value as Snapshot['mode'])}><option value="unknown">No determinada</option><option value="subscription">Suscripción</option><option value="api">API</option></select></label>
   {mode==='subscription'&&<label>Plan mensual (USD) <input type="number" min="0" max="100000" step="0.01" value={monthly} onChange={e=>setMonthly(e.target.value)}/></label>}
   <label>Ventana 5 h (%) <input type="number" min="0" max="100" step="0.01" value={session} onChange={e=>setSession(e.target.value)}/></label>
   <label>Cuota semanal (%) <input type="number" min="0" max="100" step="0.01" value={week} onChange={e=>setWeek(e.target.value)}/></label>
   <button type="submit">Guardar observación</button>
   {error&&<span className="warn">No se pudieron guardar los datos.</span>}
  </form>}
 </section>;
}
