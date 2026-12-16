import React from 'react';
import {validVisualEvidence,type RunnerState,type GeneralRunnerState,type VisualEvidence} from '@agent/contracts';
import {Panel,Empty,Badge} from '../../../shared/components';
export function VisualFidelity({runner,required}:{runner:RunnerState|null;required:boolean}){
 const history=runner?.schema===2&&Array.isArray(runner.history)?(runner as GeneralRunnerState).history:[];
 const evidence=history.flatMap(h=>h.conclusion==='success'&&validVisualEvidence(h.claudeLocal?.visual)?[h.claudeLocal!.visual as VisualEvidence]:[]).at(-1);
 return <Panel title="Fidelidad visual">{evidence?<><div className="panel-body"><Badge>Pixel Perfect · PASS</Badge><p>{evidence.results.length} capturas · 0 píxeles diferentes</p><p className="muted">Evidencia local: .agent-trigger-lab/visual-evidence/{evidence.artifactId}</p></div><div className="table-wrap"><table><thead><tr><th>Escenario</th><th>Resolución</th><th>Diferencias</th></tr></thead><tbody>{evidence.results.map(r=><tr key={r.scenario+':'+r.width}><td>{r.scenario}</td><td>{r.width} × {r.height}</td><td>{r.differentPixels} px</td></tr>)}</tbody></table></div></>:<Empty title={required?'Verificación visual pendiente':'Sin evidencia visual'}>{required?'Se exige al finalizar el desarrollo. Consulta el Registro para diferencias y correcciones.':'Se activa cuando existe prototipo/design/maqueta.html.'}</Empty>}</Panel>;
}
