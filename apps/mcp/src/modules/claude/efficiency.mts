import {parseClaudeUsage,type ClaudeEfficiency} from '@agent/contracts';
import type {ReviewModel} from './session.mjs';
import {teamRoles,validateTeamCapacity} from './team.mjs';
export type ReviewRole=typeof teamRoles[number];
// Host-owned, deterministic routing. Never delegates writes or trusts a model
// to change capacity. Paths are stronger evidence than prose/role labels.
export function selectReviewRoles(activity:Record<string,unknown>,paths:readonly string[],capacity:number,mode:ClaudeEfficiency='BALANCED'):ReviewRole[]{
 validateTeamCapacity(capacity);if(capacity===1)return [];
 const text=[activity.objective,activity.title,...(Array.isArray(activity.acceptance)?activity.acceptance:[])].filter((v):v is string=>typeof v==='string').join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const p=paths.join(' ').toLowerCase(),has=(re:RegExp)=>re.test(p);
 const security=has(/(?:^|[ /._-])(?:auth|oauth|security|permissions?|roles?|credentials?|crypto|session|payments?|billing|migration)(?:[ /._-]|$)/)||/\b(?:autenticacion|autorizacion|credenciales|permisos|seguridad|multi.?tenant|migracion de datos|pagos|payment|oauth|authentication|authorization|security)\b/.test(text);
 const front=has(/(?:^|[ /])(?:web|frontend|client|ui)(?:[ /]|$)|\.tsx?\s?$/)&&has(/(?:^|[ /])(?:web|frontend|client|ui)(?:[ /]|$)|\.tsx(?: |$)/);
 const back=has(/(?:^|[ /])(?:api|backend|server|database)(?:[ /]|$)/);
 const contracts=has(/(?:^|[ /])contracts(?:[ /]|$)/);
 const cross=front&&back||contracts&&(front||back);
 const architecture=cross||/\b(?:arquitectura|architecture|concurrencia|concurrency|transaccion|transaction|migracion|migration)\b/.test(text);
 const complex=paths.length>=9||/\b(?:regresion integral|integracion compleja|critical|critico|algoritmo complejo|complex algorithm)\b/.test(text);
 const roles:ReviewRole[]=[];
 if(security)roles.push('Seguridad y límites');
 if(mode!=='ECONOMY'){
  if(architecture)roles.push('Diseño técnico');
  if(complex)roles.push('QA y pruebas');
  if(cross)roles.push('Integración');
 }
 if(mode==='DEEP'){
  if(!roles.includes('QA y pruebas'))roles.push('QA y pruebas');
  if(!roles.includes('Revisión de código'))roles.push('Revisión de código');
  if(!roles.includes('Diseño técnico')&&paths.length>=4)roles.push('Diseño técnico');
 }
 return [...new Set(roles)].slice(0,Math.min(capacity-1,mode==='ECONOMY'?1:capacity-1));
}
export function selectReviewModel(role:string,activity:Record<string,unknown>,paths:readonly string[],mode:ClaudeEfficiency):ReviewModel|undefined{
 if(mode==='DEEP'||role==='Seguridad y límites'||role==='Diseño técnico')return;
 const critical=selectReviewRoles(activity,paths,5,'BALANCED').includes('Seguridad y límites');
 if(critical)return;
 return paths.length>=9||selectReviewRoles(activity,paths,5,'BALANCED').includes('Diseño técnico')?'sonnet':'haiku';
}
export const conciseHandoff='Comunicación entre agentes: devuelve únicamente hallazgos accionables, archivo/símbolo, riesgo, evidencia y prueba recomendada; no repitas la EDT ni Pstack. Si no detectas hallazgos, indícalo. Usa bullets breves, sin introducciones ni despedidas. Separa hallazgos confirmados de hipótesis; no vuelvas a narrar el trabajo ya registrado. No reduzcas el análisis, no ocultes incertidumbre ni resumas código, criterios de aceptación o errores de manera ambigua.';
export const pragmaticImplementation='Implementación pragmática: reutiliza módulos, contratos, componentes y patrones existentes; elige la solución más pequeña que cumpla íntegramente los requisitos y criterios de aceptación. No crees abstracciones, capas, dependencias o generalizaciones sin necesidad demostrada. No sacrifiques arquitectura Pstack, seguridad, accesibilidad, precisión visual, pruebas, manejo de errores ni mantenibilidad. Antes de añadir una capa o dependencia, identifica el requisito que la hace necesaria. No es una autorización para recortar alcance.';
export const phasePstackPaths=(available:readonly string[],mode:ClaudeEfficiency,phase:'plan'|'review'|'tdd'|'implementation'|'repair')=>{
 const all=available.filter(p=>p.startsWith('skills/')).sort();
 if(mode==='DEEP')return all;
 // Shared verified prefix: all five audit principles and TDD. Avoid routinely
 // injecting PR/shipping/automation playbooks into read-only or local work.
 const core=all.filter(p=>p.startsWith('skills/principle-')||p==='skills/tdd/SKILL.md');
 const relevant=phase==='repair'?'skills/poteto-mode/playbooks/bug-fix.md':phase==='implementation'?'skills/poteto-mode/playbooks/feature.md':null;
 return [...core,...(relevant&&all.includes(relevant)?[relevant]:[])];
};
export function invocationTimeout(phase:'plan'|'review'|'tdd'|'implementation'|'repair',remainingMs:number){
 // No operational phase cap. The explicit launch deadline and Stop still apply.
 void phase;return remainingMs;
}
// Soft thresholds measure reported output and newly processed input (including
// cache creation). They are not billing or account quota estimates. No deadline
// changes; spending is observational only. Stop only on repeated candidates.
export function createActivityEfficiency(mode:ClaudeEfficiency){
 const limits=mode==='ECONOMY'?{output:120000,fresh:350000}:mode==='DEEP'?{output:480000,fresh:1400000}:{output:240000,fresh:700000};
 let output=0,fresh=0,calls=0,partial=false,warned=false,last:{fingerprint:string;failure:string;diagnostic:string}|undefined;const seen=new Set<string>();
 function observe(message:string){const s=parseClaudeUsage(message);if(!s)return;calls++;if(s.partial||s.output===null||s.input===null||s.cacheWrite===null)partial=true;output+=s.output??0;fresh+=(s.input??0)+(s.cacheWrite??0);}
 function failure(fingerprint:string,failure:string,diagnostic:string){
  const over=output>=limits.output||fresh>=limits.fresh;
  const warn=over&&!warned;if(warn)warned=true;
  const same=last?.failure===failure;
  const unchanged=!!same&&last?.fingerprint===fingerprint;
  const key=JSON.stringify([fingerprint,failure,diagnostic]),cycle=seen.has(key);seen.add(key);
  last={fingerprint,failure,diagnostic};
  return {warn,stop:unchanged||cycle,reason:unchanged?'unchanged':cycle?'cycle':null,output,fresh,calls,partial,limits};
 }
 return {observe,failure};
}
export function cacheReuse(read:number,write:number,input:number):number|null{const total=read+write+input;return total>0?read/total:null}
