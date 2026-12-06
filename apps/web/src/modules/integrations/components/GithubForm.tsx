import React from 'react';
import {Field,Modal} from '../../../shared/components';
import type {GithubFormProps} from '../types';
import {useGithubForm} from '../hooks/useGithubForm';
export function GithubForm({base,config,onClose,onSaved}:GithubFormProps){
 const {repos,repo,setRepo,opts,setOpts,branch,setBranch,workflow,setWorkflow,busy,error,load,inspect,save}=useGithubForm(base,config,onClose,onSaved);
 return <Modal title="Vincular repositorio GitHub" onClose={onClose}><p className="muted">Usamos la sesión de GitHub CLI de tu equipo. No almacenamos su token ni reutilizamos credenciales del conector de ChatGPT.</p>
 {repos&&<div className="callout">Sesión verificada: <strong>{repos.user.login}</strong> · hasta {repos.limit} repositorios. Puedes escribir otro repositorio autorizado.</div>}
 {error&&<div className="inline-error" role="alert">{error}</div>}
 <Field label="Repositorio"><input list="repo-options" value={repo} placeholder="owner/repository" onChange={e=>{setRepo(e.target.value);setOpts(null)}}/><datalist id="repo-options">{repos?.repositories.map(r=><option key={r.name} value={r.name}/>)}</datalist></Field>
 <div className="actions"><button className="secondary" disabled={busy} onClick={load}>Actualizar lista</button><button className="secondary" disabled={busy||!repo.trim()} onClick={inspect}>Consultar ramas y workflows</button></div>
 {opts&&<><div className="callout"><strong>Lectura disponible</strong> · {opts.permissions.push?'Permiso push informado':'Sin permiso push'} · la protección de ramas y reglas adicionales pueden restringir escrituras.</div><Field label="Rama base"><select value={branch} onChange={e=>setBranch(e.target.value)}>{opts.branches.map(b=><option key={b.name} value={b.name}>{b.name}{b.protected?' · protegida':''}</option>)}</select></Field><Field label="Workflow activo"><select value={workflow} onChange={e=>setWorkflow(e.target.value)}>{opts.workflows.map(w=><option key={w.id} value={w.id}>{w.name} · {w.path}</option>)}</select></Field><p className="muted">Hasta {opts.limit} ramas y workflows por consulta. Solo se registra la selección; no se modifica el repositorio.</p></>}
 <div className="modal-actions"><button className="secondary" onClick={onClose}>Cancelar</button><button className="primary" disabled={busy||!opts||!branch||!workflow} onClick={save}>{busy?'Consultando…':'Guardar conexión'}</button></div></Modal>
}
