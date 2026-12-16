import React from 'react';
import {validVisualEvidence,visualSummary,type RunnerState,type GeneralRunnerState,type VisualEvidence} from '@agent/contracts';
import {Panel,Empty,Badge} from '../../../shared/components';
export function VisualFidelity({runner,required}:{runner:RunnerState|null;required:boolean}){
 const history=runner?.schema===2&&Array.isArray(runner.history)?(runner as GeneralRunnerState).history:[];
 const evidence=history.flatMap(h=>h.conclusion==='success'&&validVisualEvidence(h.claudeLocal?.visual)?[h.claudeLocal!.visual as VisualEvidence]:[]).at(-1);
 const summary=evidence?visualSummary(evidence):null;
 return <Panel title="Fidelidad visual">{evidence&&summary?<><div className="panel-body"><Badge>{summary.differentPixels===0?'Pixel Perfect · PASS':'Fidelidad visual · PASS'}</Badge><p>{evidence.results.length} capturas · {summary.similarity.toFixed(6)}% · {summary.differentPixels} píxeles diferentes</p>{evidence.schema===2&&<p className="muted">Mínimo global 99,9991% · por captura 99,998% · peor resultado observado</p>}<p className="muted">Evidencia local: .agent-trigger-lab/visual-evidence/{evidence.artifactId}</p></div><div className="table-wrap"><table><thead><tr><th>Escenario</th><th>Resolución</th><th>Diferencias</th></tr></thead><tbody>{summary.rows.map(r=><tr key={r.scenario+':'+r.width}><td>{r.scenario}</td><td>{r.width} × {r.height}</td><td>{r.worstPixels} px</td></tr>)}</tbody></table></div></>:<Empty title={required?'Verificación visual pendiente':'Sin evidencia visual'}>{required?'Se exige al finalizar el desarrollo. Consulta el Registro para diferencias y correcciones.':'Se activa cuando existe prototipo/design/maqueta.html.'}</Empty>}</Panel>;
}
