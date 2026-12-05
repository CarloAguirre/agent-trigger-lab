import {ActivityScope,EdtImportStatus,type Activity,type Stage,type ProjectDetail,type ProjectSummary} from '@agent/contracts';
import {createHash,randomUUID} from 'node:crypto';
const text=(x:unknown,max=12000)=>{if(x===null||x===undefined)return '';if(typeof x!=='string'&&typeof x!=='number')throw Error('Valor de celda no soportado');const s=String(x).trim();if(s.length>max)throw Error('Texto excede límite');return s};
const num=(x:unknown)=>{if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>1e7)throw Error('Horas o semana inválidas');return x};
const norm=(x:unknown)=>text(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
const round=(n:number)=>Math.round(n*10000)/10000;
export type ParsedEdt=Pick<ProjectDetail,'activities'|'stages'|'assumptions'|'weekly'|'warnings'|'headerRow'>;
export type EdtSheets=Record<string,unknown[][]|undefined>;
export interface ProjectSnapshotInput {name:string;filename:string;digest:string;parsed:ParsedEdt}
export interface ProjectStore {get(id:string):ProjectDetail;list():ProjectSummary[];save(input:ProjectSnapshotInput):ProjectDetail}
export function parseEDT(sheets:EdtSheets,digest:string):ParsedEdt{
 if(!/^[a-f0-9]{64}$/.test(digest))throw Error('Hash de origen inválido');
 const rows=sheets.EDT_Detalle;
 if(!Array.isArray(rows)||rows.length>5004)throw Error('Se requiere EDT_Detalle (máximo 5000 actividades)');
 const required=['wbs','tramo','fase','modulo','submodulo','actividad / entregable','fuente','perfil','equipo kora','hh base','descripcion especifica'];
 const h=rows.slice(0,15).findIndex(r=>required.every(k=>r.map(norm).includes(k)));
 if(h<0)throw Error('No se encontraron las columnas requeridas en EDT_Detalle');
 const headers=rows[h].map(norm);if(required.some(k=>headers.filter(x=>x===k).length!==1))throw Error('Encabezados ambiguos');
 const activities:Activity[]=[],warnings:string[]=[];
 for(let i=h+1;i<rows.length;i++){
 const r=rows[i],get=(k:string)=>r[headers.indexOf(k)];
 if(r.every(x=>x===null||x===undefined||x===''))continue;
 const wbs=text(get('wbs'),120),role=text(get('perfil'),120),team=text(get('equipo kora'),120),title=text(get('actividad / entregable')),phase=text(get('fase')),stage=text(get('tramo'),120);
 if(!wbs||!role||!team||!title||!phase||!stage)throw Error('Fila '+(i+1)+': datos obligatorios incompletos');
 const hours=num(get('hh base'));const roleColumn=headers.indexOf(norm(role));
 if(roleColumn<0)throw Error('Fila '+(i+1)+': no existe columna de HH del perfil');
 const roleHours=num(r[roleColumn]);if(Math.abs(hours-roleHours)>0.011)warnings.push('Fila '+(i+1)+': HH base y HH por perfil difieren; se conserva HH base.');
 activities.push({id:digest.slice(0,16)+'-'+(i+1),row:i+1,wbs,stage,phase,module:text(get('modulo')),submodule:text(get('submodulo')),title,source:text(get('fuente')),role,team,hours,roleHours,description:text(get('descripcion especifica')),scope:norm(team)==='desarrollo'?ActivityScope.DEVELOPMENT:ActivityScope.EXTERNAL,status:EdtImportStatus.IMPORTED});
 }
 if(!activities.length)throw Error('EDT sin actividades');
 const stages:Stage[]=[];
 const tr=sheets.Tramos||[];const th=tr.findIndex(r=>['tramo','semana inicio','semana fin'].every(k=>r.map(norm).includes(k)));
 if(th>=0){const hdr=tr[th].map(norm);for(const r of tr.slice(th+1)){const get=(k:string)=>r[hdr.indexOf(k)];if(!get('tramo'))continue;const start=num(get('semana inicio')),end=num(get('semana fin'));if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end>520)throw Error('Ventana de tramo inválida');const code=text(get('tramo'),120);if(stages.some(s=>s.code===code))throw Error('Tramo duplicado');stages.push({code,start,end,title:text(get('seccion del proyecto')),deliverable:text(get('entregable / alcance'))});}}
 else warnings.push('Tramos ausente o sin estructura reconocida: no se asignan semanas.');
 for(const a of activities)if(!stages.some(s=>s.code===a.stage)){stages.push({code:a.stage,title:a.phase,start:null,end:null,deliverable:''});warnings.push('Tramo '+a.stage+' sin ventana referencial.');}
 const assumptions:ParsedEdt['assumptions']=[];const su=sheets.Supuestos||[];const sh=su.findIndex(r=>r.map(norm).includes('criterio / condicion'));if(sh>=0){const hdr=su[sh].map(norm);for(const r of su.slice(sh+1)){const condition=text(r[hdr.indexOf('criterio / condicion')]);if(condition)assumptions.push({type:text(r[hdr.indexOf('tipo')]),source:text(r[hdr.indexOf('origen')]),condition});}}
 const weekly:ParsedEdt['weekly']=[];const we=sheets.Roadmap_Semanal||[];const wh=we.findIndex(r=>r.map(norm).includes('semana')&&r.map(norm).includes('desarrollo'));if(wh>=0){const hdr=we[wh].map(norm);for(const r of we.slice(wh+1)){const week=text(r[hdr.indexOf('semana')],120);if(!week)continue;weekly.push({week,development:num(r[hdr.indexOf('desarrollo')]),phases:text(r[hdr.indexOf('fases activas')])});}}
 return {activities,stages,assumptions,weekly,warnings,headerRow:h+1};
}
export function summarize(p:ProjectDetail):ProjectSummary{
 const groups=new Map<string,{team:string;count:number;hours:number}>();for(const a of p.activities){const g=groups.get(a.team)||{team:a.team,count:0,hours:0};g.count++;g.hours+=a.hours;groups.set(a.team,g)}
 const dev=p.activities.filter(a=>a.scope==='DEVELOPMENT');
 return {id:p.id,name:p.name,status:p.status,createdAt:p.createdAt,source:p.source,metrics:{activities:p.activities.length,development:dev.length,external:p.activities.length-dev.length,hours:round(p.activities.reduce((s,a)=>s+a.hours,0)),developmentHours:round(dev.reduce((s,a)=>s+a.hours,0)),weeks:p.stages.reduce((m,s)=>Math.max(m,s.end||0),0),teams:[...groups.values()].map(g=>({...g,hours:round(g.hours)}))}};
}
export function buildProjectSnapshot({name,filename,digest,parsed}:ProjectSnapshotInput):ProjectDetail{
 name=text(name,160);filename=text(filename,200);if(!name||!filename.toLowerCase().endsWith('.xlsx')||/[\\/]/.test(filename))throw Error('Nombre o archivo inválido');
 const p:ProjectDetail={id:randomUUID(),name,status:EdtImportStatus.IMPORTED,createdAt:new Date().toISOString(),source:{filename,sha256:digest,sheet:'EDT_Detalle',headerRow:parsed.headerRow},...parsed};
 if(Buffer.byteLength(JSON.stringify(p))>32*1024*1024)throw Error('Proyecto demasiado grande');return p;
}
export const sha256=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
