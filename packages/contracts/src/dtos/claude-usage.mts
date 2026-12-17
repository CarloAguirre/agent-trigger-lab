import type {ActivityTiming} from './activity-time.mjs';
import type {KnowledgeRuleSummary} from './operational-knowledge.mjs';
// Read-only accounting of CLI-reported results. Never authorizes development.
export const claudeUsagePrefix='[ACC] Consumo Claude v1 | ';
export const claudeUsageKeys=['input','output','cacheRead','cacheWrite','costUsd'] as const;
export type ClaudeUsageKey=typeof claudeUsageKeys[number];
export type ClaudeUsagePhase='plan'|'tdd'|'implementation'|'review'|'repair';
export type ClaudeUsageSample={phase:ClaudeUsagePhase;outcome:'ok'|'failed';partial?:true}&Record<ClaudeUsageKey,number|null>;
const object=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const token=(v:unknown):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1e12?v:null;
const cost=(v:unknown):number|null=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e6?v:null;
export function claudeUsageFromResult(result:unknown,phase:ClaudeUsagePhase,outcome:ClaudeUsageSample['outcome']):ClaudeUsageSample{
 const r=object(result),u=object(r.type==='result'?r.usage:null);
 return {phase,outcome,input:token(u.input_tokens),output:token(u.output_tokens),cacheRead:token(u.cache_read_input_tokens),cacheWrite:token(u.cache_creation_input_tokens),costUsd:cost(r.type==='result'?r.total_cost_usd:null)};
}
export function encodeClaudeUsage(s:ClaudeUsageSample):string{
 return claudeUsagePrefix+s.phase+' | '+s.outcome+' | entrada='+ (s.input??'NA')+' | salida='+(s.output??'NA')+' | caché leída='+(s.cacheRead??'NA')+' | caché creada='+(s.cacheWrite??'NA')+' | USD='+(s.costUsd===null?'NA':s.costUsd.toFixed(8))+(s.partial?' | parcial':'');
}
export function parseClaudeUsage(message:string):ClaudeUsageSample|null{
 if(!message.startsWith(claudeUsagePrefix))return null;
 const m=/^(plan|tdd|implementation|review|repair) \| (ok|failed) \| entrada=(NA|\d{1,13}) \| salida=(NA|\d{1,13}) \| caché leída=(NA|\d{1,13}) \| caché creada=(NA|\d{1,13}) \| USD=(NA|\d{1,7}\.\d{8})( \| parcial)?$/.exec(message.slice(claudeUsagePrefix.length));
 if(!m)return null;
 const n=(i:number,validate:(v:unknown)=>number|null)=>m[i]==='NA'?null:validate(Number(m[i]));
 const s:ClaudeUsageSample={phase:m[1] as ClaudeUsagePhase,outcome:m[2] as ClaudeUsageSample['outcome'],input:n(3,token),output:n(4,token),cacheRead:n(5,token),cacheWrite:n(6,token),costUsd:n(7,cost),...(m[8]?{partial:true as const}:{})};
 return claudeUsageKeys.some((k,i)=>m[i+3]!=='NA'&&s[k]===null)?null:s;
}
export type UsageMetric={total:number;reported:number;partial?:true};
export type ClaudeUsageTotals={calls:number;failed:number}&Record<ClaudeUsageKey,UsageMetric>;
export interface ClaudeUsageGroup {activityId:string|null;totals:ClaudeUsageTotals}
export const claudeEfficiencyPrefix='[ACC] Eficiencia Claude v1 | ';
export interface ClaudeEfficiencyReport {phases:{phase:ClaudeUsagePhase;totals:ClaudeUsageTotals}[];agents:{slot:number;totals:ClaudeUsageTotals}[];routing:{model:'default'|'sonnet'|'haiku';calls:number}[];resumeRequests:number;resumed:number;stoppedRepairs:number}
export interface ClaudeUsageReport {total:ClaudeUsageTotals;groups:ClaudeUsageGroup[];truncated:boolean;learning?:KnowledgeRuleSummary[];efficiency?:ClaudeEfficiencyReport;timing?:ActivityTiming[];timingTruncated?:boolean}
export function emptyClaudeUsage():ClaudeUsageTotals{
 return {calls:0,failed:0,input:{total:0,reported:0},output:{total:0,reported:0},cacheRead:{total:0,reported:0},cacheWrite:{total:0,reported:0},costUsd:{total:0,reported:0}};
}
function add(t:ClaudeUsageTotals,s:ClaudeUsageSample){
 t.calls++;if(s.outcome==='failed')t.failed++;
 for(const k of claudeUsageKeys){const v=s[k];if(v!==null){t[k].total+=v;t[k].reported++;if(s.partial)t[k].partial=true}}
}
export function summarizeClaudeUsage(rows:readonly {activityId:string|null;message:string}[],truncated=false):ClaudeUsageReport{
 const total=emptyClaudeUsage(),groups=new Map<string|null,ClaudeUsageTotals>(),phases=new Map<ClaudeUsagePhase,ClaudeUsageTotals>(),agents=new Map<number,ClaudeUsageTotals>(),routing=new Map<'default'|'sonnet'|'haiku',number>();
 let resumeRequests=0,resumed=0,stoppedRepairs=0;
 function append<K>(map:Map<K,ClaudeUsageTotals>,key:K,s:ClaudeUsageSample){let group=map.get(key);if(!group){group=emptyClaudeUsage();map.set(key,group)}add(group,s);}
 for(const row of rows){
  const s=parseClaudeUsage(row.message);
  if(s){if((s.phase==='plan')!==(row.activityId===null))continue;append(groups,row.activityId,s);append(phases,s.phase,s);add(total,s);continue;}
  const tagged=/^\[ACC\] Agente 0([1-5]) \| USAGE \| (.+)$/.exec(row.message);
  if(tagged&&row.activityId!==null){const sample=parseClaudeUsage(tagged[2]);if(sample&&sample.phase!=='plan')append(agents,Number(tagged[1]),sample);continue;}
  const route=/^\[ACC\] Eficiencia Claude v1 \| (plan|tdd|implementation|review|repair) \| (default|sonnet|haiku) \| (new|resume)$/.exec(row.message);
  if(route&&(route[1]==='plan')===(row.activityId===null)&&(route[2]==='default'||route[1]==='review')&&(route[3]==='new'||route[1]==='repair'||route[1]==='implementation')){const model=route[2] as 'default'|'sonnet'|'haiku';routing.set(model,(routing.get(model)??0)+1);if(route[3]==='resume')resumeRequests++;continue;}
  if(row.activityId!==null&&(row.message==='[ACC] ACC-EFF-001 · Sesión de reparación reutilizada y confirmada'||row.message==='[ACC] ACC-EFF-001 · Sesión TDD a implementación reutilizada y confirmada'))resumed++;
  if(row.activityId!==null&&/^\[ACC\] ACC-EFF-003 · Reparación detenida sin progreso · (?:unchanged|budget-stagnant|cycle)$/.test(row.message))stoppedRepairs++;
 }
 const efficiency={phases:[...phases].map(([phase,totals])=>({phase,totals})),agents:[...agents].sort((a,b)=>a[0]-b[0]).map(([slot,totals])=>({slot,totals})),routing:[...routing].map(([model,calls])=>({model,calls})),resumeRequests,resumed,stoppedRepairs};
 return {total,groups:[...groups].map(([activityId,totals])=>({activityId,totals})),truncated,efficiency};
}
