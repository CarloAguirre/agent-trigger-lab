import React,{useState} from 'react';
import {useClaudeAccountUsage} from '../hooks/useClaudeAccountUsage';
import {readQuotaObservation,saveQuotaObservation,type QuotaObservation} from '../domain/account-usage';
const percent=(n:number)=>n.toLocaleString('es-CL',{maximumFractionDigits:2})+'%';
const date=(n:number)=>new Date(n).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'});
function inputDate(n:number|null|undefined){if(n==null)return '';const d=new Date(n);const z=(v:number)=>String(v).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T'+z(d.getHours())+':'+z(d.getMinutes())}
function read(){try{return readQuotaObservation(window.localStorage)}catch{return null}}
export function AccountUsage(){
 const {data,loading,reload}=useClaudeAccountUsage(),live=data?.snapshot??null;
 const [saved,setSaved]=useState<QuotaObservation|null>(read),[open,setOpen]=useState(false),[error,setError]=useState(false);
 const [session,setSession]=useState(''),[week,setWeek]=useState(''),[sessionReset,setSessionReset]=useState(''),[weekReset,setWeekReset]=useState('');
 const value=(s:string)=>s.trim()===''?null:Number(s),reset=(s:string)=>s.trim()===''?null:new Date(s).getTime();
 function toggle(){
  if(!open){const now=Date.now(),expired=(n:number|null|undefined)=>n!=null&&n<=now;
   setSession(expired(saved?.sessionResetAt)?'':saved?.sessionPercent?.toString()??'');setWeek(expired(saved?.weeklyResetAt)?'':saved?.weeklyPercent?.toString()??'');
   setSessionReset(expired(saved?.sessionResetAt)?'':inputDate(saved?.sessionResetAt));setWeekReset(expired(saved?.weeklyResetAt)?'':inputDate(saved?.weeklyResetAt));setError(false)}
  setOpen(v=>!v);
 }
 function save(e:React.FormEvent){e.preventDefault();try{
  const next:QuotaObservation={schema:2,sessionPercent:value(session),weeklyPercent:value(week),sessionResetAt:reset(sessionReset),weeklyResetAt:reset(weekReset),observedAt:Date.now()};
  saveQuotaObservation(window.localStorage,next);setSaved(next);setError(false);setOpen(false);
 }catch{setError(true)}}
 const quota=(label:string,n:number|null,resetAt:number|null,resetText?:string|null)=>{
  const stale=live?data?.status==='stale':resetAt!==null&&resetAt<=Date.now();
  return <div className={'usage-quota '+(stale?'stale':'')}>
   <div className="usage-quota-label"><strong>{label}</strong><span>{n===null?'Sin dato':percent(n)+' usado'}{stale?' · desactualizado':''}</span></div>
   {n===null?<div className="usage-quota-empty" aria-label={label+': sin dato'}/>:<progress aria-label={label+(stale?' (registro vencido)':'')} max={100} value={n} className={n>=100?'limit':n>=80?'near':''}/>}
   {resetText&&<small>{stale?'Reinicio registrado: ':'Reinicia: '}{resetText}</small>}
   {!resetText&&resetAt!==null&&<small>{stale?'Reinicio registrado: ':'Reinicia: '}{date(resetAt)}</small>}
  </div>
 };
 return <section className="usage-quotas" aria-label="Cuotas de la cuenta Claude">
  <div className="usage-toolbar"><small>Cuotas de la cuenta · {live?(data?.status==='fresh'?'Claude /usage · ':'Última consulta válida · ')+date(live.observedAt):loading?'Consultando Claude…':saved?'Sin sincronización · registro manual '+date(saved.observedAt):'Consulta no disponible'}</small><div className="actions"><button className="quiet" type="button" disabled={loading} onClick={reload}>{loading?'Consultando…':'Consultar cuotas'}</button>{!live&&!loading&&<button className="quiet" type="button" aria-expanded={open} onClick={toggle}>{open?'Cerrar':'Registro manual'}</button>}</div></div>
  {quota('Sesión actual (5 h)',live?live.session.usedPercent:saved?.sessionPercent??null,live?null:saved?.sessionResetAt??null,live?.session.resetText)}
  {quota('Semana actual (todos los modelos)',live?live.week.usedPercent:saved?.weeklyPercent??null,live?null:saved?.weeklyResetAt??null,live?.week.resetText)}
  {open&&!live&&<form className="usage-quota-form" onSubmit={save}>
   <label className="field">Sesión actual (%)<input type="number" min="0" max="100" step="0.01" value={session} onChange={e=>setSession(e.target.value)}/></label>
   <label className="field">Reinicio sesión (opcional)<input type="datetime-local" value={sessionReset} onChange={e=>setSessionReset(e.target.value)}/></label>
   <label className="field">Semana actual (%)<input type="number" min="0" max="100" step="0.01" value={week} onChange={e=>setWeek(e.target.value)}/></label>
   <label className="field">Reinicio semanal (opcional)<input type="datetime-local" value={weekReset} onChange={e=>setWeekReset(e.target.value)}/></label>
   <button className="secondary" type="submit">Guardar cuotas</button>
   {error&&<small className="warn" role="alert">Revisa los porcentajes y las fechas de reinicio.</small>}
  </form>}
 </section>;
}
