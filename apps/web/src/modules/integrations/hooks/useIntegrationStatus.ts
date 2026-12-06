import {useState} from 'react';
import type {Health} from '@agent/contracts';
import type {IntegrationBase,DialogKind} from '../types';
import {getHealth} from '../services/integrations.service';
const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error);
export function useIntegrationStatus(base:IntegrationBase){
 const [health,setHealth]=useState<Health|null>(null),[dialog,setDialog]=useState<DialogKind>(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[copied,setCopied]=useState(false);
 async function check(){setBusy(true);setError('');try{setHealth(await getHealth(base))}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 return {health,dialog,setDialog,error,setError,busy,copied,setCopied,check};
}
