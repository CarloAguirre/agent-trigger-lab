import React from 'react';
import {Field,Modal} from '../../../shared/components';
import type {ConfigFormProps} from '../types';
import {useConfigForm} from '../hooks/useConfigForm';
export function ConfigForm({kind,base,config,onClose,onSaved}:ConfigFormProps){
 const {chat,value,setValue,ref,setRef,busy,error,save}=useConfigForm(kind,base,config,onClose,onSaved);
 return <Modal title={chat?'Acceso opcional a ChatGPT':'Referencia de metodología Pstack'} onClose={onClose}><form onSubmit={save}><p className="muted">{chat?'No necesitas una URL para planificar ni ejecutar proyectos v7. El código temporal vincula la solicitud MCP con el proyecto. Si usas ChatGPT Web, puedes guardar un enlace privado como acceso directo opcional; deja el campo vacío para eliminarlo. No uses enlaces públicos /share/.':'Selecciona el repositorio y la referencia de metodología para Desarrollo. El planificador verifica internamente la versión auditada cuando prepara el contexto.'}</p>
 {error&&<div className="inline-error" role="alert">{error}</div>}<Field label={chat?'URL privada (opcional)':'Repositorio Pstack'}><input required={!chat} value={value} onChange={e=>setValue(e.target.value)} placeholder={chat?'https://chatgpt.com/c/…':'owner/repo'}/></Field>{!chat&&<Field label="Rama, tag o commit"><input required value={ref} onChange={e=>setRef(e.target.value)}/></Field>}
 <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Cancelar</button><button className="primary" disabled={busy}>{busy?'Guardando…':'Guardar referencia'}</button></div></form></Modal>
}
