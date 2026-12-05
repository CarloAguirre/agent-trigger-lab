import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec=promisify(execFile);
// Preserve the existing CLI invocation, environment, timeout and output cap.
// Authorization and permitted operations remain the responsibility of the engines.
export async function runGithubCli(args:string[]):Promise<unknown>{
 return JSON.parse((await exec('gh',args,{timeout:20000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'}})).stdout);
}
export type ActivityBridge=(data:Record<string,unknown>)=>Promise<unknown>;
export function createActivityBridge(fetchLocal:typeof fetch=fetch,errorMessage='MCP no disponible'):ActivityBridge{
 return async data=>{
  const endpoint=data.action==='workspace-details'?'workspace-details':'activity-v68';
  const response=await fetchLocal('http://127.0.0.1:8788/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error(errorMessage);
  return response.json();
 };
}
