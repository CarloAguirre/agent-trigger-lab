import type {ProjectDetail} from '../dtos/projects.mjs';
import type {ValidatedPlan} from '../dtos/planning.mjs';
import type {GeneralSelection,GeneralHistoryEntry} from '../dtos/runner.mjs';
type Dict=Record<string,unknown>;
const record=(v:unknown):Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Dict:{};
// General project policy: exact repository, base ref, reviewed file paths.
export const isSha=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
export const isProjectId=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
export const isRepository=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(s)&&!s.endsWith('/.')&&!s.endsWith('/..');
export const isBranch=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=250&&!s.startsWith('-')&&!/[\x00-\x20~^:?*\[\\]/.test(s)&&!s.includes('..')&&!s.includes('@{')&&!s.endsWith('/')&&!s.endsWith('.');
export function isWorkflow(value:unknown):boolean{const w=record(value);return typeof w.id==='number'&&Number.isSafeInteger(w.id)&&w.id>0&&typeof w.path==='string'&&/^\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml$/.test(w.path)}
export function projectEligible(project:unknown,github:unknown):boolean{const p=record(project),g=record(github),source=record(p.source);return isProjectId(p.id)&&typeof source.sha256==='string'&&/^[a-f0-9]{64}$/.test(source.sha256)&&Array.isArray(p.activities)&&p.activities.length>0&&p.activities.length<=100&&isRepository(g.repository)&&isBranch(g.branch)&&isSha(g.baseSha)&&isWorkflow(g.workflow)}
// Deny sensitive/control-plane files, traversal, wildcards and hidden files except explicitly safe config.
export function safePath(p:unknown):p is string{
 if(typeof p!=='string'||p.length<1||p.length>240||!p.split('/').every(x=>/^[A-Za-z0-9_@+.-]+$/.test(x)&&x!=='.'&&x!=='..'))return false;
 return !p.split('/').some(x=>/^(?:\.git(?:hub)?|\.env(?:\..*)?|\.npmrc|\.ssh|\.aws|\.pstack|AGENTS\.md|node_modules|dist|secrets?|credentials?|id_rsa|id_ed25519)$/i.test(x)||/\.(?:pem|key|pfx|p12|kdbx)$/i.test(x)||x.startsWith('.')&&!['.gitignore','.editorconfig'].includes(x));
}
export function validPaths(paths:unknown):paths is string[]{return Array.isArray(paths)&&paths.length>0&&paths.length<=40&&new Set(paths).size===paths.length&&paths.every(safePath)}
export function validGeneralContext(value:unknown):boolean{const c=record(value),r=record(c.repository);return c.schema===2&&projectEligible({id:c.projectId,source:{sha256:c.edtSha},activities:c.activities},{repository:r.name,branch:r.branch,baseSha:r.sha,workflow:r.workflow})&&typeof c.contextHash==='string'&&/^[a-f0-9]{64}$/.test(c.contextHash)}
export function genericChanges(paths:unknown,files:unknown):boolean{
 if(!validPaths(paths)||!Array.isArray(files)||!files.length||files.length>paths.length)return false;
 const entries:Dict[]=files.map(record),names=entries.map(x=>x.filename);
 return new Set(names).size===names.length&&entries.every(f=>typeof f.filename==='string'&&paths.includes(f.filename)&&typeof f.status==='string'&&['added','modified','removed'].includes(f.status)&&!f.previous_filename);
}
export function selectGeneral(project:ProjectDetail,plan:ValidatedPlan,history:GeneralHistoryEntry[]):GeneralSelection{
 const done=new Set(history.filter(x=>x.conclusion==='success'||x.conclusion==='human_accepted').map(x=>x.activityId));
 const pending=plan.activities.filter(a=>!done.has(a.id));
 if(!pending.length)return {phase:'PROJECT_COMPLETED'};
 const a=pending.find(a=>a.dependencies.every(x=>done.has(x)));
 if(!a)return {phase:'HUMAN_REQUIRED',message:'No hay actividades con dependencias satisfechas.'};
 const source=project.activities.find(x=>x.id===a.id);
 if(!source)return {phase:'BLOCKED',message:'Actividad no encontrada'};
 const task={...a,wbs:source.wbs,title:source.title,description:source.description};
 if(a.mode!=='AGENT'||source.scope!=='DEVELOPMENT'||a.blockers.length)return {phase:'HUMAN_REQUIRED',task,message:a.blockers.length?'Impedimentos pendientes: '+a.blockers.join(' · ').slice(0,350):'Actividad requiere aceptación humana.'};
 if(!('paths' in a)||!validPaths(a.paths))return {phase:'BLOCKED',task,message:'Alcance de archivos inválido.'};
 return {phase:'NEXT_READY',task:{...task,paths:a.paths}};
}
