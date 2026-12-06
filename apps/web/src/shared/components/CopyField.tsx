import React,{useEffect,useRef,useState} from 'react';
import {Icon} from './Icon';
export function CopyField({value,label,rows=2}:{value:string;label:string;rows?:number}){
 const [feedback,setFeedback]=useState(''),input=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>setFeedback(''),[value]);
 async function copy(){
  try{await navigator.clipboard.writeText(value);setFeedback('Copiado al portapapeles.')}
  catch{input.current?.focus();input.current?.select();setFeedback('Selecciona y copia el texto con Ctrl+C.')}
 }
 return <div className="launch-copy"><label><span>{label}</span><textarea ref={input} aria-label={label} readOnly value={value} rows={rows} spellCheck={false} onFocus={e=>e.target.select()}/></label><div className="actions"><button type="button" className="secondary" onClick={copy}><Icon name={feedback.startsWith('Copiado')?'check':'copy'} size={15}/> {feedback.startsWith('Copiado')?'Copiado':'Copiar'}</button><small role="status">{feedback}</small></div></div>
}
