import {homedir} from 'node:os';
import {join} from 'node:path';
import {lstat,open} from 'node:fs/promises';
import {validVisualEvidence,unifiedId,type GeneralRunnerState,type RunnerState} from '@agent/contracts';

const pngSignature=Buffer.from([137,80,78,71,13,10,26,10]);
const maxPngBytes=8*1024*1024;
export async function readVisualEvidenceImage(
 runner:RunnerState|null,projectId:string,artifact:string,scenario:string,widthText:string,kind:string,
 root=join(homedir(),'.agent-trigger-lab','visual-evidence')
):Promise<{png:string}|null>{
 if(!unifiedId(projectId)||!unifiedId(artifact)||! /^[a-z][a-z0-9-]{0,39}$/.test(scenario)||! /^(1440|768|390)$/.test(widthText)||! /^(reference|actual|diff)$/.test(kind))return null;
 if(runner?.schema!==2||runner.projectId!==projectId||!Array.isArray(runner.history))return null;
 const history=(runner as GeneralRunnerState).history;
 const proof=history.flatMap(h=>h.conclusion==='success'&&h.claudeLocal?.projectId===projectId&&validVisualEvidence(h.claudeLocal.visual)?[h.claudeLocal.visual]:[]).find(v=>v.artifactId===artifact);
 if(!proof)return null;
 const width=Number(widthText),row=proof.results.find(v=>v.scenario===scenario&&v.width===width);
 if(!row)return null;
 const repeat=proof.schema!==1?proof.rechecks.find(v=>v.scenario===scenario&&v.width===width):undefined;
 const effective=(v:{differentPixels:number;effectivePixels?:number})=>v.effectivePixels??v.differentPixels;
 // All three images must come from the same observation. Prefer the worst
 // effective result, then the worst exact count, never the prettiest frame.
 const repeated=!!repeat&&(effective(repeat)>effective(row)||effective(repeat)===effective(row)&&repeat.differentPixels>row.differentPixels);
 const dir=join(root,artifact),file=join(dir,scenario+'-'+width+'x'+row.height+'-'+kind+(repeated?'-repeat':'')+'.png');
 try{
  for(const path of [root,dir]){const stat=await lstat(path);if(!stat.isDirectory()||stat.isSymbolicLink())return null}
  const before=await lstat(file);
  if(!before.isFile()||before.isSymbolicLink()||before.size<33||before.size>maxPngBytes)return null;
  const handle=await open(file,'r');
  try{
   const stat=await handle.stat();
   if(!stat.isFile()||stat.ino!==before.ino||stat.dev!==before.dev||stat.size!==before.size)return null;
   const bytes=Buffer.alloc(stat.size);let offset=0;
   while(offset<bytes.length){const part=await handle.read(bytes,offset,bytes.length-offset,offset);if(!part.bytesRead)return null;offset+=part.bytesRead}
   if(!bytes.subarray(0,8).equals(pngSignature)||bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(8)!==13||bytes.readUInt32BE(16)!==width||bytes.readUInt32BE(20)!==row.height)return null;
   return {png:bytes.toString('base64')};
  }finally{await handle.close()}
 }catch{return null}
}
