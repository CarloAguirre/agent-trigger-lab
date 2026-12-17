import React from 'react';
import {useLocalCdStatus} from '../../orchestration';
import {Field,KV} from '../../../shared/components';
import type {ExecutionSettings} from '../types';
import {Connection} from './Connection';
export function AgentConnection({settings,repository}:{settings:ExecutionSettings;repository?:string}){
 const {profile,locked,onChange}=settings,claude=profile.agent==='CLAUDE';
 const connection=useLocalCdStatus(repository,claude||profile.localCd,claude?'CLAUDE':'DESKTOP');
 return <Connection icon="chat" title="Entorno agéntico" description="Agente de desarrollo · metodología Pstack mediante MCP" status={connection.connected?'Conectado':claude?'Pendiente de conexión':locked?'Configuración bloqueada':'Canal de trabajo'} tone={connection.connected?'good':claude?'warn':'info'}>
  <div className="agent-settings">
   <Field label="Agente de ejecución"><select aria-label="Agente de ejecución" value={profile.agent} disabled={locked} onChange={e=>onChange({agent:e.target.value==='CLAUDE'?'CLAUDE':'DESKTOP',localCd:e.target.value!=='CLAUDE',integrationPr:profile.integrationPr})}><option value="DESKTOP">ChatGPT Desktop</option><option value="CLAUDE">Claude Code</option></select></Field>
   <KV rows={ [['Repositorio',repository??'Configura GitHub primero'],['Validación',claude?'CI local (build y test)':'GitHub Actions'],['Metodología','Pstack Full · MCP']]}/>
   {claude?<><p>Abre este repositorio en VS Code. Ejecuta <strong>ACC: Connect local repository</strong>, selecciona Claude Code y vincula con el código de sesión de ACC.</p><p>{connection.connected?'Proyecto local vinculado. Claude trabajará en la carpeta abierta; los commits verificados se publicarán después de las pruebas locales.':'Esperando la conexión del proyecto local. No necesitas indicar una ruta ni clonar desde ACC.'}</p><p>Requiere Claude Code instalado y autenticado, repositorio limpio y sincronizado. Pstack se conecta automáticamente mediante MCP.</p></>:<><p>Abre Agent Control Center en el panel lateral de tu conversación de ChatGPT Desktop.</p><label className="agent-option"><input type="checkbox" checked={profile.localCd} disabled={locked} onChange={e=>onChange({...profile,localCd:e.target.checked})}/> CD local mediante ACC Connector</label></>}
   {claude&&(profile.maxAgents??1)>1&&<label className="agent-option"><input type="checkbox" checked={profile.parallel===true} disabled={locked} onChange={e=>{const {parallel:_old,...rest}=profile;onChange({...rest,...(e.target.checked?{parallel:true as const}:{})})}}/> Implementación paralela de actividades independientes</label>}
   {claude&&profile.parallel&&<p className="muted">Play autoriza candidatos locales aislados; solo se publican en orden, con validación del SHA integrado. El máximo de agentes es global.</p>}
   {claude&&<label className="agent-option"><input type="checkbox" checked={profile.postgres===true} disabled={locked} onChange={e=>{const {postgres:_old,...rest}=profile;onChange({...rest,...(e.target.checked?{postgres:true as const}:{})})}}/> PostgreSQL local por proyecto (Docker)</label>}
   {claude&&profile.postgres&&<p className="muted">Play autoriza crear/reutilizar un contenedor y volumen propios, migraciones SQL y bases de prueba aisladas. Sin acceso a producción. Docker debe estar disponible.</p>}
   <label className="agent-option"><input type="checkbox" checked={profile.integrationPr} disabled={locked} onChange={e=>onChange({...profile,integrationPr:e.target.checked})}/> Crear PR borrador al finalizar</label>
   <p className="muted">{locked?'El perfil no puede modificarse durante la ejecución ni al recuperar un proyecto iniciado.':'La configuración se confirma al pulsar Play.'}</p>
  </div>
 </Connection>;
}
