import React from 'react';
import {Field,KV} from '../../../shared/components';
import type {ExecutionSettings} from '../types';
import {Connection} from './Connection';
export function AgentConnection({settings,repository}:{settings:ExecutionSettings;repository?:string}){
 const {profile,locked,onChange}=settings,claude=profile.agent==='CLAUDE';
 return <Connection icon="chat" title="Entorno agéntico" description="Agente de desarrollo · metodología Pstack mediante MCP" status={locked?'Configuración bloqueada':'Canal de trabajo'} tone="info">
  <div className="agent-settings">
   <Field label="Agente de ejecución"><select aria-label="Agente de ejecución" value={profile.agent} disabled={locked} onChange={e=>onChange({...profile,agent:e.target.value==='CLAUDE'?'CLAUDE':'DESKTOP',localCd:e.target.value!=='CLAUDE'})}><option value="DESKTOP">ChatGPT Desktop</option><option value="CLAUDE">Claude Code</option></select></Field>
   <KV rows={ [['Repositorio',repository??'Configura GitHub primero'],['Validación',claude?'CI local (build y test)':'GitHub Actions'],['Metodología','Pstack Full · MCP']]}/>
   {claude?<p>ACC prepara automáticamente un workspace temporal desde el repositorio GitHub configurado. Requiere Claude Code instalado y autenticado, y Git con acceso al repositorio. No necesitas indicar una ruta local.</p>:<><p>Abre Agent Control Center en el panel lateral de tu conversación de ChatGPT Desktop.</p><label className="agent-option"><input type="checkbox" checked={profile.localCd} disabled={locked} onChange={e=>onChange({...profile,localCd:e.target.checked})}/> CD local mediante ACC Connector</label></>}
   <label className="agent-option"><input type="checkbox" checked={profile.integrationPr} disabled={locked} onChange={e=>onChange({...profile,integrationPr:e.target.checked})}/> Crear PR borrador al finalizar</label>
   <p className="muted">{locked?'El perfil no puede modificarse durante la ejecución ni al recuperar un proyecto iniciado.':'La configuración se confirma al pulsar Play.'}</p>
  </div>
 </Connection>;
}
