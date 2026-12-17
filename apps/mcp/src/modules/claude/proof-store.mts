import {mkdirSync,lstatSync,readFileSync,openSync,writeFileSync,fsyncSync,closeSync,renameSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {validClaudeLocalScope,matchesClaudeLocalEvidence,type ClaudeLocalScope,type ClaudeLocalEvidence} from '@agent/contracts';
// Host-owned local evidence journal; outside model workspace, no authorization
// tokens or mutable acceptance decisions. Never use a proof for a different SHA.
export function createLocalProofStore(root:string){
 function file(scope:ClaudeLocalScope){
  if(!validClaudeLocalScope(scope))throw Error('Invalid local evidence scope');
  return join(root,scope.projectId+'-'+scope.commit+(scope.verificationOnly?'-verify-'+createHash('sha256').update(JSON.stringify([scope.proposalHash,scope.activityId])).digest('hex'):'')+'.json');
 }
 function read(scope:ClaudeLocalScope):ClaudeLocalEvidence|null{
  const path=file(scope);
  try{
   const dir=lstatSync(root),st=lstatSync(path);
   if(!dir.isDirectory()||dir.isSymbolicLink()||!st.isFile()||st.isSymbolicLink()||st.size>128*1024)throw Error('Invalid persisted local evidence');
   const p:unknown=JSON.parse(readFileSync(path,'utf8'));
   if(!matchesClaudeLocalEvidence(p,scope))throw Error('Invalid persisted local evidence');
   return p;
  }catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e}
 }
 function save(scope:ClaudeLocalScope,proof:ClaudeLocalEvidence){
  if(!matchesClaudeLocalEvidence(proof,scope))throw Error('Invalid local validation proof');
  mkdirSync(root,{recursive:true,mode:0o700});
  const path=file(scope),existing=read(scope);
  if(existing){if(JSON.stringify(existing)!==JSON.stringify(proof))throw Error('Conflicting persisted local evidence');return}
  const tmp=join(root,'.'+randomUUID()+'.tmp');let fd:number|undefined;
  try{
   fd=openSync(tmp,'wx',0o600);writeFileSync(fd,JSON.stringify(proof),'utf8');fsyncSync(fd);closeSync(fd);fd=undefined;
   renameSync(tmp,path);
   // The local file is durable before push. On Windows opening a directory
   // for fsync is unsupported; do not claim protection from disk failure.
   if(process.platform!=='win32'){const d=openSync(root,'r');try{fsyncSync(d)}finally{closeSync(d)}}
  }finally{if(fd!==undefined)closeSync(fd);try{unlinkSync(tmp)}catch{}}
 }
 return {read,save};
}
