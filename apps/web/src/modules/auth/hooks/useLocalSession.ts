import {useState,useEffect,type FormEvent} from 'react';
import {hasSession,setSession,clearSession} from '../../../shared/services/session';
import {verifyLocalSession} from '../services/auth.service';
const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error);
export function useLocalSession(){
 const [ready,setReady]=useState(false),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(hasSession());
 useEffect(()=>{let alive=true;const expired=()=>{setReady(false);setCode('');setError('La sesión expiró. Introduce el código de la API.')};window.addEventListener('agent-session-expired',expired);if(hasSession())verifyLocalSession().then(()=>{if(alive)setReady(true)}).catch(e=>{if(alive)setError(errorMessage(e))}).finally(()=>{if(alive)setBusy(false)});return()=>{alive=false;window.removeEventListener('agent-session-expired',expired)}},[]);
 async function login(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');try{setSession(code.trim());await verifyLocalSession();setCode('');setReady(true)}catch(e){clearSession();setError(errorMessage(e))}finally{setBusy(false)}}
 return {ready,code,setCode,error,busy,login};
}
