import React,{useEffect,useRef,useState} from 'react';
import {validVisualEvidence,visualSummary,type RunnerState,type GeneralRunnerState,type VisualEvidence} from '@agent/contracts';
import {Panel,Empty,Badge,Modal} from '../../../shared/components';
import {useVisualImage,type VisualImageKind} from '../hooks/useVisualImage';
import './VisualFidelity.css';

type Capture=ReturnType<typeof visualSummary>['rows'][number];
type Scope={projectId:string;artifact:string;capture:Capture};
const labels:Record<string,string>={initial:'Inicio',arithmetic:'Aritmética',iva:'IVA',discount:'Descuento','division-error':'Error de división',shortcuts:'Atajos'};
const name=(id:string)=>labels[id]??id.replaceAll('-',' ');
const number=(n:number)=>n.toLocaleString('es-CL');
const score=(n:number)=>n.toLocaleString('es-CL',{minimumFractionDigits:6,maximumFractionDigits:6})+'%';
const kinds=[['reference','Referencia'],['actual','Aplicación'],['diff','Diferencias']] as const;
const keyOf=(r:Capture)=>r.scenario+':'+r.width;
const match=(r:Capture)=>100*(1-r.worstPixels/r.totalPixels);

function CaptureImage({projectId,artifact,capture,kind,enabled=true}:{kind:VisualImageKind;enabled?:boolean}&Scope){
 const {url,error}=useVisualImage(projectId,artifact,capture.scenario,capture.width,kind,enabled);
 const title=kinds.find(k=>k[0]===kind)![1];
 return <div className="vf-image" style={{aspectRatio:capture.width+'/'+capture.height}}>
  {url?<img src={url} alt={title+' · '+name(capture.scenario)+' · '+capture.width+' × '+capture.height}/>:<span className="vf-image-placeholder">{error?'Captura local no disponible':enabled?'Cargando…':'Vista previa'}</span>}
 </div>;
}
function CaptureCard({scope,onSelect,failed}:{scope:Scope;onSelect:(kind:VisualImageKind)=>void;failed:boolean}){
 const {capture:r}=scope;
 const element=useRef<HTMLElement>(null),[visible,setVisible]=useState(false);
 useEffect(()=>{
  const target=element.current;
  if(!target||typeof IntersectionObserver==='undefined'){setVisible(true);return}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect()}},{rootMargin:'200px'});
  observer.observe(target);return ()=>observer.disconnect();
 },[]);
 return <article ref={element} className="vf-card">
  <div className="vf-card-head"><div><h3>{name(r.scenario)}</h3><span className="muted">{r.width} × {r.height}</span></div><Badge tone={failed?'bad':'info'}>{failed?'Fuera de umbral':r.worstPixels===0?'Tolerancia técnica':'Diferencia mínima'}</Badge></div>
  <div className="vf-previews">{kinds.map(([kind,label])=><button key={kind} type="button" className="vf-preview" onClick={()=>onSelect(kind)} aria-label={'Ampliar '+label+' de '+name(r.scenario)}>
   <CaptureImage {...scope} kind={kind} enabled={visible}/><span>{label}</span>
  </button>)}</div>
  <div className="vf-card-footer"><span><strong>{score(match(r))}</strong> fidelidad</span><span>{number(r.worstExactPixels)} px exactos · {number(r.worstPixels)} efectivos</span></div>
 </article>;
}
function Comparison({scope,initial,onClose}:{scope:Scope;initial:VisualImageKind;onClose:()=>void}){
 const [kind,setKind]=useState(initial),r=scope.capture;
 return <Modal title={name(r.scenario)+' · '+r.width+' × '+r.height} eyebrow="FIDELIDAD VISUAL" onClose={onClose}>
  <div className="vf-detail">
   <div className="vf-detail-toolbar"><div role="group" aria-label="Tipo de captura" className="vf-segment">{kinds.map(([id,label])=><button type="button" key={id} aria-pressed={kind===id} onClick={()=>setKind(id)}>{label}</button>)}</div><span className="muted">{number(r.worstExactPixels)} px exactos · {number(r.worstPixels)} efectivos</span></div>
   <CaptureImage key={kind} {...scope} kind={kind}/>
   <p className="muted">{kind==='diff'?'Los píxeles resaltados corresponden a diferencias exactas, incluidas las aceptadas por la tolerancia.':'Captura original de la evidencia local, sin modificar.'}</p>
   <small className="muted">Se muestra la observación con mayor diferencia efectiva; en empate, la de mayor diferencia exacta. Los máximos del resumen pueden provenir de otra repetición.</small>
  </div>
 </Modal>;
}
export function VisualFidelity({projectId,runner,required}:{projectId:string;runner:RunnerState|null;required:boolean}){
 const [selected,setSelected]=useState<{key:string;kind:VisualImageKind}|null>(null);
 const history=runner?.schema===2&&Array.isArray(runner.history)?(runner as GeneralRunnerState).history:[];
 const evidence=history.flatMap(h=>h.conclusion==='success'&&validVisualEvidence(h.claudeLocal?.visual)?[h.claudeLocal!.visual as VisualEvidence]:[]).at(-1);
 const summary=evidence?visualSummary(evidence):null;
 if(!evidence||!summary)return <Panel title="Fidelidad visual"><Empty title={required?'Verificación visual pendiente':'Sin evidencia visual'}>{required?'Las capturas estarán disponibles cuando finalice la validación.':'Se activa cuando existe prototipo/design/maqueta.html.'}</Empty></Panel>;
 const issues=summary.rows.filter(r=>r.worstExactPixels>0).sort((a,b)=>b.worstPixels-a.worstPixels||b.worstExactPixels-a.worstExactPixels);
 const perfect=summary.rows.filter(r=>r.worstExactPixels===0),failedKeys=new Set(summary.failed.map(keyOf));
 const capture=selected?issues.find(r=>keyOf(r)===selected.key):undefined;
 return <Panel title="Fidelidad visual" extra={<Badge tone="good">{summary.exactDifferentPixels===0?'Pixel Perfect':'Validación aprobada'}</Badge>}>
  <div className="panel-body vf-layout">
   <div className="vf-hero"><div className="vf-score"><span className="vf-kicker">Fidelidad efectiva</span><strong>{score(summary.similarity)}</strong><small>Exacta: {score(summary.exactSimilarity)}</small></div><div className="vf-metrics"><div><span>Capturas exactas</span><strong>{perfect.length}<small> / {summary.rows.length}</small></strong></div><div><span>Píxeles efectivos</span><strong>{number(summary.differentPixels)}</strong><small>{number(summary.exactDifferentPixels)} exactos</small></div></div></div>
   <div className="vf-section-heading"><div><h3>Capturas con diferencias</h3><p>Compara la maqueta, el resultado y los píxeles discrepantes.</p></div><span>{issues.length} de {summary.rows.length}</span></div>
   {issues.length?<div className="vf-grid">{issues.map(r=><CaptureCard key={evidence.artifactId+':'+keyOf(r)} scope={{projectId,artifact:evidence.artifactId,capture:r}} failed={failedKeys.has(keyOf(r))} onSelect={kind=>setSelected({key:keyOf(r),kind})}/>)}</div>:<div className="vf-perfect-empty">Todas las capturas coinciden exactamente con la referencia.</div>}
   {!!perfect.length&&<details className="vf-perfect"><summary>{perfect.length} capturas con coincidencia exacta (100%)</summary><div>{perfect.map(r=><span key={keyOf(r)}>{name(r.scenario)} · {r.width} × {r.height}</span>)}</div></details>}
   <details className="vf-evidence"><summary>Detalles de validación</summary>{evidence.schema!==1&&<p>Mínimo global 99,9991% · por captura 99,998% · peor resultado observado</p>}<p>Evidencia local: .agent-trigger-lab/visual-evidence/{evidence.artifactId}</p></details>
  </div>
  {capture&&selected&&<Comparison key={evidence.artifactId+':'+selected.key} scope={{projectId,artifact:evidence.artifactId,capture}} initial={selected.kind} onClose={()=>setSelected(null)}/>}
 </Panel>;
}
