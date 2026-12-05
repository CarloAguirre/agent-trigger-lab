// Historical adapter retained only for compatibility tests; never selected by the activated launcher.
import {mkdirSync,readFileSync,readdirSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import type {ProjectDetail,ProjectSummary} from '@agent/contracts';
import {buildProjectSnapshot,summarize,type ProjectStore,type ProjectSnapshotInput} from '../domain/project-snapshot.js';
const idOk=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
export function createProjects(root:string):ProjectStore{
 const dir=join(root,'projects-v64');
 function get(id:string):ProjectDetail{if(!idOk(id))throw Error('Proyecto inválido');const b=readFileSync(join(dir,id+'.json'));if(b.length>32*1024*1024)throw Error('Proyecto excede límite');const p=JSON.parse(b.toString('utf8')) as ProjectDetail;if(p.id!==id)throw Error('Identidad incorrecta');return p}
 function list():ProjectSummary[]{let names:string[];try{names=readdirSync(dir)}catch(e){if(e instanceof Error&&'code' in e&&e.code==='ENOENT')return [];throw e}return names.filter(n=>n.endsWith('.json')&&idOk(n.slice(0,-5))).map(n=>summarize(get(n.slice(0,-5)))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))}
 function save(input:ProjectSnapshotInput):ProjectDetail{
 const p=buildProjectSnapshot(input);
 mkdirSync(dir,{recursive:true,mode:0o700});
 const target=join(dir,p.id+'.json');const data=JSON.stringify(p);writeFileSync(target+'.tmp',data,{mode:0o600,flag:'wx'});renameSync(target+'.tmp',target);return p;
 }
 return {get,list,save};
}
