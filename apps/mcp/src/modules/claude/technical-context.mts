import {createHash} from 'node:crypto';
import {safePath,isPrototypePath,isRepository,isSha} from '@agent/contracts';
export function technicalSnapshot(repository:string,commit:string,tree:string,paths:readonly string[]){
 if(!isRepository(repository)||!isSha(commit))throw Error('Invalid technical snapshot binding');
 const entries:{path:string;blob:string}[]=[];
 for(const row of tree.split('\0')){
  const m=/^100644 blob ([a-f0-9]{40})\t([^\r\n]+)$/.exec(row);
  if(m&&safePath(m[2])&&!isPrototypePath(m[2])&&!/(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/.test(m[2]))entries.push({path:m[2],blob:m[1]});
 }
 entries.sort((a,b)=>a.path.localeCompare(b.path,'en'));
 const roots=new Map<string,number>();
 for(const e of entries){const parts=e.path.split('/'),root=parts.length>2?parts.slice(0,2).join('/'):parts.length>1?parts[0]:'(root)';roots.set(root,(roots.get(root)??0)+1)}
 const dirs=new Set(paths.map(p=>p.slice(0,p.lastIndexOf('/')+1)).filter(Boolean));
 const relevant=entries.filter(e=>paths.includes(e.path)||[...dirs].some(d=>e.path.startsWith(d))||/(?:^|\/)(?:package\.json|tsconfig\.json|README\.md)$/.test(e.path));
 const ordered=[...relevant.filter(e=>paths.includes(e.path)),...relevant.filter(e=>!paths.includes(e.path))];
 const data={schema:1,repository,commit,roots:[...roots].slice(0,40),files:ordered.slice(0,120),truncated:ordered.length>120||roots.size>40};
 const content=JSON.stringify(data);
 return {content,hash:createHash('sha256').update(content).digest('hex'),files:data.files.length};
}
