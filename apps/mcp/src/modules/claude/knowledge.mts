import {lstat,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {validPaths,visualReferencePath} from '@agent/contracts';
import type {ProgressSink} from './progress.mjs';

// Versioned, reviewed host rules. No model output can install or activate rules.
export const knowledgeRules=Object.freeze([
 Object.freeze({
  id:'ACC-VIS-001',version:1,category:'visual-assets',status:'approved' as const,
  origin:'k-Calc KC.003: one logo assertion failed; exact asset replacement passed 73/73 tests',
  instruction:'Reutiliza literalmente recursos gráficos originales (SVG, imágenes y data URI Base64) del prototipo versionado; no reconstruyas ni transcribas cadenas largas a mano. Si no puedes copiar un recurso con exactitud, informa a ACC; no alteres la maqueta ni relajes las pruebas.',
  remediation:'restore-unique-inline-png',
  validation:'Repetir build/test y conservar comprobación visual y prueba sobre SHA definitivo.'
 }),
 Object.freeze({id:'ACC-VIS-002',version:1,category:'visual-stability',status:'approved' as const,origin:'KC.007 post-interaction capture timing',instruction:'Compara estados visuales estabilizados después de interacción y red; no adaptes la app al instante de captura.',remediation:'stable-visual-capture',validation:'Capturas consecutivas idénticas por sesión.'}),
 Object.freeze({id:'ACC-VIS-003',version:1,category:'visual-reproducibility',status:'approved' as const,origin:'KC.007 residual corner pixels varied between executions',instruction:'Ante diferencias, verifica reproducibilidad independiente de ambos lados; no elijas el mejor resultado ni restes ruido.',remediation:'repeat-independent-sessions',validation:'Comparar ambas ejecuciones y conservar la peor diferencia.'}),
 Object.freeze({id:'ACC-VIS-004',version:1,category:'visual-tolerance',status:'approved' as const,origin:'Operator-approved technical tolerance 99.9991% global / 99.998% per capture',instruction:'Conserva pruebas funcionales y estados de escenario; exige 99,9991% global y 99,998% individual sin redondear ni enmascarar píxeles.',remediation:'bounded-visual-acceptance',validation:'Contrato compartido, prueba sobre SHA definitivo y evidencia de repetición.'}),
 Object.freeze({id:'ACC-VIS-005',version:1,category:'visual-font-dependency',status:'approved' as const,origin:'KC.007 external font or stylesheet unavailable on reference after successful manual run',instruction:'Una falla de fuentes de la referencia es un impedimento del verificador, no motivo para cambiar la app. Reutiliza los recursos exactos de la ejecución y no aceptes fuentes de reemplazo.',remediation:'bounded-font-fetch-cache',validation:'Reintentos acotados y carga completa de fuentes en cada sesión; detener si no se obtiene el recurso.'})
]);
const frontend=(p:string)=>/^apps\/web\/src\/.+\.(?:tsx?|jsx?|css|html)$/.test(p);
export function knowledgeContext(visualRequired:boolean,planning:boolean,paths:readonly string[]){
 return visualRequired&&(planning||paths.some(frontend))?'\n'+knowledgeRules.map(r=>'Regla operativa '+r.id+': '+r.instruction).join('\n')+'\n':'';
}
export function exactLogoFailure(output:string):boolean{
 // Exact observed incident only. Multiple failed assertions, other assets,
 // generic image diffs and ambiguous results go through normal diagnosis.
 return /the SVG symbols and the logo are those of the mockup/i.test(output)&&
 /AssertionError[^\r\n]*el logo difiere de la maqueta/i.test(output)&&
 /^(?:ℹ|#)\s+fail\s+1\s*$/m.test(output)&&
 !/^(?:ℹ|#)\s+fail\s+(?:[2-9]|\d{2,})\s*$/m.test(output);
}
const images=(text:string)=>[...text.matchAll(/data:image\/png;base64,[A-Za-z0-9+/=]+/g)].map(m=>m[0]);
function pngHeader(uri:string){
 const encoded=uri.slice('data:image/png;base64,'.length);
 if(encoded.length>1_000_000||encoded.length%4!==0)return null;
 const data=Buffer.from(encoded,'base64');
 if(data.toString('base64')!==encoded||data.length<33||data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||data.subarray(12,16).toString()!=='IHDR')return null;
 // Same dimensions, color/depth/encoding header: not a general image matcher.
 return data.subarray(0,29);
}
async function regularText(root:string,path:string){
 let file=root;
 for(const part of path.split('/')){
  file=join(file,part);const s=await lstat(file).catch(e=>{if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e});
  if(!s||s.isSymbolicLink())return null;
 }
 const s=await lstat(file);if(!s.isFile()||s.size>2*1024*1024)return null;
 const bytes=await readFile(file),text=bytes.toString('utf8');
 if(!Buffer.from(text,'utf8').equals(bytes))return null;
 return {file,text};
}
type RepairInput={root:string;allowed:string[];changed:string[];reference:string;failure:string;authorize:()=>Promise<void>;inspect:()=>Promise<string[]>;emit:ProgressSink};
export async function repairKnownVisualFailure(input:RepairInput):Promise<boolean>{
 const {root,allowed,changed,reference,failure,authorize,inspect,emit}=input;
 if(!exactLogoFailure(failure)||!validPaths(allowed)||!validPaths(changed)||changed.some(p=>!allowed.includes(p)))return false;
 const original=images(reference);
 if(original.length!==1)return false;
 const header=pngHeader(original[0]);if(!header)return false;
 const candidates:{path:string;file:string;text:string;uri:string}[]=[];
 // Only explicitly permitted frontend source files, not tests or prototype.
 // More than one candidate is ambiguous, even if the first matches.
 for(const path of allowed.filter(frontend)){
  const file=await regularText(root,path);
  if(!file)continue;
  for(const uri of images(file.text))candidates.push({path,...file,uri});
 }
 if(candidates.length!==1)return false;
 const c=candidates[0],other=pngHeader(c.uri);
 if(!changed.includes(c.path)||c.uri===original[0]||!other||!header.equals(other))return false;
 await authorize();
 const current=await inspect();
 if(current.length!==changed.length||current.some(p=>!changed.includes(p)))return false;
 const fresh=await regularText(root,c.path);
 if(!fresh||fresh.text!==c.text)return false;
 await writeFile(fresh.file,c.text.replace(c.uri,()=>original[0]),'utf8');
 const verified=await inspect();
 if(!verified.includes(c.path)||verified.some(p=>!changed.includes(p)))throw Error('Known repair changed unauthorized paths');
 emit('[ACC] '+knowledgeRules[0].id+' · Recurso PNG original restaurado · '+c.path+' · sin IA; pendiente de validación');
 return true;
}
export const knowledgeReference=visualReferencePath;
