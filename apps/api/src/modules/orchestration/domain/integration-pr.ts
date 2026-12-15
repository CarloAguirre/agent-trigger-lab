import {isRepository,isSha,isBranch,unifiedId,unifiedSecret,type IntegrationPrEvidence} from '@agent/contracts';
type Input={repository:string;baseBranch:string;branch:string;base:string;head:string;proposalHash:string;projectId:string};
function record(v:unknown):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Respuesta PR inválida');return v as Record<string,unknown>}
export async function createVerifiedDraftPr(gh:(a:string[])=>unknown|Promise<unknown>,s:Input,assertCurrent:()=>Promise<void>,now=Date.now):Promise<IntegrationPrEvidence>{
 if(!isRepository(s.repository)||!unifiedId(s.projectId)||!unifiedSecret(s.proposalHash)||!isSha(s.base)||!isSha(s.head)||s.base===s.head||!isBranch(s.baseBranch)||s.branch!=='experiment/project-'+s.projectId||s.branch===s.baseBranch)throw Error('Alcance de PR inválido');
 function verify(v:unknown):IntegrationPrEvidence{
  const p=record(v),head=record(p.head),base=record(p.base);
  if(typeof p.number!=='number'||!Number.isSafeInteger(p.number)||p.number<=0||p.state!=='open'||p.draft!==true||head.sha!==s.head||head.ref!==s.branch||record(head.repo).full_name!==s.repository||base.sha!==s.base||base.ref!==s.baseBranch||record(base.repo).full_name!==s.repository)throw Error('PR existente o creado no coincide con alcance y SHA verificados');
  return {number:p.number,head:s.head,base:s.base,createdAt:now(),draft:true};
 }
 await assertCurrent();
 const endpoint='repos/'+s.repository+'/pulls';
 const head=s.repository.split('/')[0]+':'+s.branch;
 const found=await gh(['api',endpoint+'?state=open&head='+encodeURIComponent(head)+'&base='+encodeURIComponent(s.baseBranch)+'&per_page=100']);
 if(!Array.isArray(found)||found.length>1)throw Error('Estado de PR ambiguo; no se creará otro');
 await assertCurrent();
 if(found.length===1)return verify(found[0]);
 // Explicit runtime opt-in; draft only, never merge or update base.
 const created=await gh(['api',endpoint,'--method','POST','-f','head='+s.branch,'-f','base='+s.baseBranch,'-f','title=ACC: desarrollo verificado '+s.projectId,'-f','body=Plan '+s.proposalHash+'; SHA validado '+s.head+'. Aceptación funcional y merge pendientes.','-F','draft=true']);
 const proof=verify(created);await assertCurrent();return proof;
}
