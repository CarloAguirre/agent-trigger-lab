import React from 'react';
import {Badge,Panel} from '../../../shared/components';
import {CopyField} from '../../../shared/components/CopyField';
import {useHostProbe} from '../hooks/useHostProbe';
export function HostProbe({projectId,enabled}:{projectId:string;enabled:boolean}){
 const p=useHostProbe(projectId,enabled),active=!!p.status&&!['ECHOED','EXPIRED'].includes(p.status.phase);
 if(!enabled)return null;
 return <Panel title="Laboratorio de compatibilidad de proveedores"><div className="panel-body">
 <p>Diagnóstico aislado. Comprueba el panel y la continuación, sin GitHub ni autorizaciones de desarrollo.</p>
 <div className="actions"><label>Host <select value={p.provider} disabled={p.busy||active} onChange={e=>p.setProvider(e.target.value==='chatgpt'?'chatgpt':'claude')}><option value="claude">Claude Desktop</option><option value="chatgpt">ChatGPT Desktop</option></select></label><button className="secondary" disabled={p.busy||active} onClick={p.issue}>Generar prueba</button><button className="secondary" disabled={p.busy||!p.status} onClick={p.cancel}>Cancelar prueba</button></div>
 {p.status&&<p role="status"><Badge>{p.status.phase}</Badge> · {p.status.provider} · {p.status.phase==='ECHOED'?'Eco observado; confirma que no hubo intervención humana. No acredita permisos GitHub.':'Mantén el panel del host abierto y no envíes continuaciones manuales.'}</p>}
 {p.launch&&<CopyField label="Prompt temporal de diagnóstico" value={p.launch.prompt} rows={4}/>}
 {p.error&&<p className="inline-error" role="alert">{p.error}</p>}
 </div></Panel>
}
