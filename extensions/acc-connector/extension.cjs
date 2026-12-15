'use strict';
const vscode=require('vscode');
const fs=require('node:fs/promises');
const {resolveTools,inspectWorkspace,validJob,runCandidate}=require('./runner.cjs');
const endpoint='http://127.0.0.1:3000/api/local-cd/';
let shutdown=()=>{};
async function request(action,key,body){
 const response=await fetch(endpoint+action,{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('ACC returned HTTP '+response.status);
 return response.json();
}
function activate(context){
 const output=vscode.window.createOutputChannel('ACC Local CD');
 const claudeOutput=vscode.window.createOutputChannel('ACC · Claude Code');
 const status=vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left,60);
 status.command='acc.connect';status.text='$(plug) ACC: disconnected';status.show();
 context.subscriptions.push(output,claudeOutput,status);
 let binding=null,active=null,polling=false,timer=null,connecting=false,latest=null,disposed=false;
 function show(text){status.text=text;status.command=binding?'acc.showOutput':'acc.connect';}
 function clearBinding(reason){
  if(timer)clearInterval(timer);timer=null;
  active?.controller.abort();binding=null;active=null;
  if(!disposed){show('$(plug) ACC: disconnected');output.appendLine(reason);}
 }
 async function disconnect(){
  const previous=binding;clearBinding('Local connection revoked.');
  if(previous)try{await request('disconnect',previous.key,{})}catch{if(!disposed)output.appendLine('Revocation not confirmed by ACC; pending CD cannot advance.')}
 }
 async function poll(){
  if(polling||!binding||disposed)return;polling=true;
  const current=binding;
  try{
   if(current.claude&&vscode.workspace.textDocuments.some(d=>d.isDirty)){await disconnect();output.appendLine('Unsaved editor changes: Claude connection revoked.');return;}
   const reply=await request('poll',current.key,{});
   if(binding!==current)return;
   if(current.claude){
    try{const batch=await request('progress',current.key,{after:current.cursor});if(binding!==current)return;if(!Array.isArray(batch?.events)||!Number.isSafeInteger(batch.cursor)||batch.cursor<current.cursor)throw Error('Invalid progress');
     for(const event of batch.events){if(!Number.isSafeInteger(event.seq)||event.seq<=current.cursor||!Number.isSafeInteger(event.at)||typeof event.message!=='string'||event.message.length>400||/[\x00-\x1f\x7f]/.test(event.message))continue;if(current.cursor&&event.seq>current.cursor+1)claudeOutput.appendLine('[ACC] Algunos eventos anteriores ya no están disponibles.');claudeOutput.appendLine(new Date(event.at).toLocaleTimeString()+' '+event.message);current.cursor=event.seq;}
     if(batch.events.length&&!current.opened){current.opened=true;claudeOutput.show(true)}current.progressError=false;
    }catch{if(binding===current&&!current.progressError){current.progressError=true;claudeOutput.appendLine('[ACC] Seguimiento temporalmente no disponible; no modifica la ejecución.')}}
   }
   if(!reply||!Object.hasOwn(reply,'activeJobId')||!Object.hasOwn(reply,'job'))throw Error('Invalid connector reply');
   if(active&&reply.activeJobId!==active.job.jobId){
    if(!active.reporting){active.controller.abort();output.appendLine('Job revoked or expired.');}
    return;
   }
   if(reply.job){
    if(active||!validJob(reply.job,current.config.repository)||reply.activeJobId!==reply.job.jobId)throw Error('Unexpected job');
    const work={job:reply.job,controller:new AbortController(),reporting:false};
    active=work;
    void executeWork(current,work);
   }
  }catch{if(binding===current)clearBinding('ACC connection lost. Local work stopped; reconnect explicitly.')}
  finally{polling=false}
 }
 async function executeWork(current,work){
  const {job,controller}=work;
  try{
   output.appendLine('\nActivity '+job.activityId+' · SHA '+job.commit+' · CI '+job.runId);
   const result=await runCandidate(job,current.config,{signal:controller.signal,onOutput:s=>output.append(s),onStep:name=>show('$(sync~spin) ACC: '+name)});
   if(binding!==current||active!==work||controller.signal.aborted)return;
   work.reporting=true;
   const reply=await request('report',current.key,result.report);
   if(binding!==current||active!==work)return;
   if(reply?.received!==true)throw Error('Report not acknowledged');
   if(result.report.status==='PASS'&&result.directory)latest={directory:result.directory,commit:job.commit};
   show(result.report.status==='PASS'?'$(check) ACC: CD passed':'$(error) ACC: CD failed');
   output.appendLine('\n'+result.report.status+' · evidence delivered for '+job.commit);
   if(result.report.status==='FAIL')vscode.window.showWarningMessage('ACC local CD failed. Continuation is blocked. See ACC Local CD output.');
  }catch{if(binding===current)clearBinding('Local result not confirmed. No automatic replay.')}
  finally{if(active===work)active=null}
 }
 async function connect(){
  if(binding||connecting||disposed)return;connecting=true;
  try{
   if(vscode.env.remoteName||!vscode.workspace.isTrusted||vscode.workspace.workspaceFolders?.length!==1||vscode.workspace.workspaceFolders[0].uri.scheme!=='file')throw Error('Open one trusted local repository folder.');
   const folder=vscode.workspace.workspaceFolders[0].uri.fsPath;
   const tools=await resolveTools(),workspace=await inspectWorkspace(folder,tools);
   const mode=await vscode.window.showQuickPick(['Claude Code','ChatGPT Desktop · CD local'],{title:'ACC: choose execution environment',ignoreFocusOut:true});if(!mode||disposed)return;
   const claude=mode==='Claude Code';
   const consent=await vscode.window.showWarningMessage(claude?'Allow ACC to run Claude Code in this exact open repository '+workspace.repository+', switch to an isolated integration branch, edit approved files, run npm scripts and push verified commits? Save all files, preserve uncommitted work first. This is not a security sandbox.':'Allow ACC to fetch CI-approved commits from '+workspace.repository+' into separate local worktrees and run npm install/build/test scripts as your local user? This is not a security sandbox. Use only a trusted repository.',{modal:true},'Authorize local work');
   if(consent!=='Authorize local work'||disposed)return;
   const code=await vscode.window.showInputBox({title:'ACC local session code',password:true,ignoreFocusOut:true,prompt:'Use the session code from ACC terminal; do not paste it into chat.',validateInput:v=>/^[a-f0-9]{64}$/.test(v)?undefined:'Expected the local session code'});
   if(!code||disposed)return;
   const storage=context.globalStorageUri.fsPath;await fs.mkdir(storage,{recursive:true});
   if(claude&&vscode.workspace.textDocuments.some(d=>d.isDirty))throw Error('Save all open files before connecting');
   const reply=await request('pair',code,{repository:workspace.repository,...(claude?{mode:'CLAUDE',workspace:folder}:{})});
   if(typeof reply?.key!=='string'||!/^[a-f0-9]{64}$/.test(reply.key)||reply.repository!==workspace.repository)throw Error('Pairing not confirmed');
   if(disposed){await request('disconnect',reply.key,{}).catch(()=>{});return}
   binding={key:reply.key,claude,cursor:0,opened:false,progressError:false,config:{...workspace,storage,tools}};
   show(claude?'$(check) ACC: Claude connected':'$(check) ACC: connected');output.appendLine('Connected to '+workspace.repository+'; waiting for ACC-authorized local work.');
   if(claude){claudeOutput.clear();claudeOutput.appendLine('[ACC] Proyecto vinculado. Esperando Play.');claudeOutput.show(true);}
   timer=setInterval(()=>void poll(),2500);void poll();
  }catch(e){vscode.window.showErrorMessage('ACC connection failed: '+(e instanceof Error?e.message:'Unknown error'))}
  finally{connecting=false}
 }
 context.subscriptions.push(
  vscode.commands.registerCommand('acc.connect',connect),
  vscode.commands.registerCommand('acc.disconnect',disconnect),
  vscode.commands.registerCommand('acc.showOutput',()=>binding?.claude?claudeOutput.show(true):output.show(true)),
  vscode.commands.registerCommand('acc.openCandidate',async()=>{
   if(!latest){vscode.window.showInformationMessage('No locally verified candidate in this session.');return}
   await vscode.commands.executeCommand('vscode.openFolder',vscode.Uri.file(latest.directory),true);
  }),
  vscode.workspace.onDidChangeWorkspaceFolders(()=>{if(binding)void disconnect()})
 );
 shutdown=()=>{disposed=true;void disconnect()};
 context.subscriptions.push({dispose:shutdown});
}
function deactivate(){shutdown()}
module.exports={activate,deactivate};
