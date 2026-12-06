import {useState,type FormEvent} from 'react';
import type {ConfigFormProps} from '../types';
import {saveChat,savePstack} from '../services/integrations.service';
const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error);
export function useConfigForm(kind:ConfigFormProps['kind'],base:ConfigFormProps['base'],config:ConfigFormProps['config'],onClose:ConfigFormProps['onClose'],onSaved:ConfigFormProps['onSaved']){
 const chat=kind==='chat';const [value,setValue]=useState(chat?config.chat?.url||'':config.pstack?.repository||'CarloAguirre/pstack'),[ref,setRef]=useState(config.pstack?.ref||'main'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');try{const saved=chat?await saveChat(base,value.trim()):await savePstack(base,value.trim(),ref.trim());onSaved(saved);onClose()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 return {chat,value,setValue,ref,setRef,busy,error,save};
}
