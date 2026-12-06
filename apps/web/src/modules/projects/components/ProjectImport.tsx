import React from 'react';
import type {ProjectSummary} from '@agent/contracts';
import {Modal,Field} from '../../../shared/components';
import {useProjectImport} from '../hooks/useProjectImport';
export function ProjectImport({onClose,onCreated}:{onClose:()=>void;onCreated:(project:ProjectSummary)=>void|Promise<void>}){
 const {name,setName,file,setFile,busy,error,save}=useProjectImport(onCreated);
 return <Modal title="Nuevo proyecto" onClose={()=>{if(!busy)onClose()}}><form onSubmit={save}><p className="muted">Importa el EDT desde tu equipo. Se conserva su contenido normalizado local, sin enviar documentos a servicios externos.</p>{error&&<div className="inline-error">{error}</div>}<Field label="Nombre del proyecto"><input required maxLength={160} value={name} onChange={e=>setName(e.target.value)} placeholder="Ej. Prueba EDT"/></Field><Field label="Archivo EDT (.xlsx)"><input required type="file" accept=".xlsx" onChange={e=>setFile(e.target.files?.[0]??null)}/></Field><div className="callout">EDT_Detalle, Tramos, Supuestos y Roadmap_Semanal · hasta 8 MB. Otros equipos permanecen visibles, fuera de ejecución.</div><div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary" disabled={busy||!name.trim()||!file}>{busy?'Importando…':'Importar EDT'}</button></div></form></Modal>
}
