import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join,dirname,resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {stripVTControlCharacters} from 'node:util';
import {verifyUnifiedRuntime} from './verify-unified-runtime.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),web=join(root,'apps/web');
const require=createRequire(join(web,'package.json'));
const vite=join(dirname(require.resolve('vite/package.json')),'bin/vite.js');
const children=[];
const state={WEB:false,API:false,MCP:false,EMITTER:false,NGROK:false};
let apiChild=null,apiStarted=false,stopping=false,sessionCode='',summaryShown=false,timer=null;
const skipNgrok=process.argv.includes('--no-ngrok');
const unifiedExecution=process.argv.includes('--unified-execute');
const localCd=process.argv.includes('--local-cd'),integrationPr=process.argv.includes('--integration-pr');
if(integrationPr&&!unifiedExecution)throw Error('--integration-pr requiere --unified-execute');
const claudeCode=process.argv.includes('--claude-code'),workspaceIndex=process.argv.indexOf('--claude-workspace');
const claudeWorkspace=workspaceIndex>=0&&process.argv[workspaceIndex+1]&&!process.argv[workspaceIndex+1].startsWith('--')?resolve(process.argv[workspaceIndex+1]):undefined;
if(claudeCode&&(!unifiedExecution||!skipNgrok||!claudeWorkspace))throw Error('--claude-code requiere --unified-execute --no-ngrok --claude-workspace <raíz del repositorio>');
if(!claudeCode&&workspaceIndex>=0)throw Error('--claude-workspace requiere --claude-code');
if(claudeCode&&localCd)throw Error('Claude Code valida localmente; no combina --local-cd de Desktop');
if(localCd&&!unifiedExecution)throw Error('--local-cd requiere --unified-execute');
if(unifiedExecution&&process.argv.includes('--unified-preview'))throw Error('Selecciona un solo modo v8.1');
const unifiedPreview=process.argv.includes('--unified-preview')||unifiedExecution;
const unifiedKey=unifiedPreview?randomBytes(32).toString('hex'):undefined;
const domain=process.env.AGENT_NGROK_DOMAIN||'corruptively-nonadapting-deedee.ngrok-free.dev';
if(!/^[a-z0-9][a-z0-9.-]*\.(?:ngrok-free\.dev|ngrok-free\.app|ngrok\.app)$/i.test(domain))throw Error('Dominio ngrok inválido');
const wanted='https://'+domain;
function log(name,message){console.log('['+name.padEnd(6)+'] '+message)}
async function tunnels(){
 try{
 const r=await fetch('http://127.0.0.1:4040/api/tunnels',{signal:AbortSignal.timeout(1500)});
 const j=await r.json();
 if(r.ok&&Array.isArray(j.tunnels))return j.tunnels;
 }catch{}
 return [];
}
function matches(t){return t.public_url===wanted&&/^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1):8787\/?$/.test(t.config?.addr||'')}
function printSummary(){
 if(summaryShown||stopping)return;
 summaryShown=true;
 console.log('\n========== AGENT CONTROL CENTER ==========\n');
 for(const [name,label] of [['WEB','Frontend  http://127.0.0.1:5173'],['API','Backend   http://127.0.0.1:3000'],['MCP','MCP       http://127.0.0.1:8787/mcp'],['EMITTER','Emisor    http://127.0.0.1:8788'],['NGROK','Ngrok     '+wanted+'/mcp']]){
 const status=name==='NGROK'&&skipNgrok?'OMITIDO':state[name]?'LISTO':'PENDIENTE';
 console.log(status.padEnd(10)+label);
 }
 if(sessionCode)console.log('\nCódigo de sesión local (no compartir):\n'+sessionCode);
 else console.log('\nCódigo de sesión todavía no recibido. Revisa los mensajes [API].');
 console.log('\nAbre http://127.0.0.1:5173\nCtrl+C para detener los servicios iniciados por este script.\n==========================================\n');
}
function maybeReady(){
 if(state.WEB&&state.API&&state.MCP&&state.EMITTER&&(skipNgrok||state.NGROK))printSummary();
}
function stop(code=0){
 if(stopping)return;stopping=true;process.exitCode=code;
 if(timer)clearTimeout(timer);
 const finish=()=>{for(const c of children)if(c!==apiChild&&c.exitCode===null&&c.signalCode===null)c.kill();};
 const shutdownApi=()=>{if(apiChild?.connected&&apiChild.exitCode===null&&apiChild.signalCode===null){apiChild.once('exit',finish);apiChild.send('acc-shutdown',err=>{if(err){apiChild.kill();finish();}});}else finish();};
 if(claudeCode&&unifiedKey){void fetch('http://127.0.0.1:8788/claude-v83',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+unifiedKey},body:JSON.stringify({action:'stop'}),signal:AbortSignal.timeout(30000)}).catch(()=>{}).finally(shutdownApi);}else shutdownApi();
}
function launch(name,command,args,cwd){
 const env={...process.env,NO_COLOR:'1',FORCE_COLOR:'0'};
 delete env.ACC_UNIFIED_BRIDGE_KEY;delete env.ACC_UNIFIED_PREVIEW;delete env.ACC_UNIFIED_EXECUTION;delete env.ACC_LOCAL_CD;delete env.ACC_CLAUDE_CODE;delete env.ACC_CLAUDE_WORKSPACE;delete env.ACC_INTEGRATION_PR;
 if(integrationPr&&name==='API')env.ACC_INTEGRATION_PR='1';
 if(claudeCode&&(name==='API'||name==='WEB'))env.ACC_CLAUDE_CODE='1';
 if(claudeCode&&name==='MCP')env.ACC_CLAUDE_WORKSPACE=claudeWorkspace;
 if(localCd&&(name==='API'||name==='WEB'))env.ACC_LOCAL_CD='1';
 if(unifiedKey&&(name==='API'||name==='MCP'))env.ACC_UNIFIED_BRIDGE_KEY=unifiedKey;
 if(unifiedPreview&&name==='WEB')env.ACC_UNIFIED_PREVIEW='1';
 if(unifiedExecution&&['API','MCP','WEB'].includes(name))env.ACC_UNIFIED_EXECUTION='1';
 const child=spawn(command,args,{cwd,stdio:name==='API'?['ignore','pipe','pipe','ipc']:['ignore','pipe','pipe'],windowsHide:true,env});
 children.push(child);if(name==='API')apiChild=child;
 for(const [stream,isError] of [[child.stdout,false],[child.stderr,true]]){
 const reader=createInterface({input:stream,crlfDelay:Infinity});
 reader.on('line',raw=>{
 const line=stripVTControlCharacters(raw).trim();
 if(!line)return;
 if(name==='API'){
 const code=/^Código de sesión local: ([a-f0-9]{64})$/.exec(line);
 if(code){sessionCode=code[1];state.API=true;if(summaryShown)log('API','Código de sesión local (no compartir): '+sessionCode);maybeReady();return}
 }
 if(name==='WEB'&&/VITE .*ready in/i.test(line))state.WEB=true;
 if(name==='MCP'&&line==='MCP http://127.0.0.1:8787/mcp')state.MCP=true;
 if(name==='MCP'&&line==='Local emitter http://127.0.0.1:8788')state.EMITTER=true;
 if(!stopping&&!apiStarted&&state.MCP&&state.EMITTER){apiStarted=true;void startApiChecked();}
 log(name,(isError?'stderr: ':'')+line);
 maybeReady();
 });
 }
 child.on('error',e=>{log(name,'No se pudo iniciar: '+e.message);if(sessionCode&&!summaryShown)printSummary();stop(1)});
 child.on('exit',(code,signal)=>{if(!stopping){log(name,'Proceso detenido ('+(code??signal)+')');stop(code||1)}});
}
async function startApiChecked(){
 try{
  if(unifiedExecution){const rpc=async(method,params={})=>{const r=await fetch('http://127.0.0.1:8787/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('MCP no responde');const j=await r.json();if(j.error)throw Error('MCP rechazó verificación');return j.result};if(claudeCode){const list=await rpc('tools/list');if(JSON.stringify(list.tools?.map(t=>t.name).sort())!==JSON.stringify(['get_pstack_catalog_v83','get_pstack_document_v83']))throw Error('Claude MCP catalog mismatch');log('DEV','Claude Code: catálogo Pstack local verificado; no se expone el runner Desktop.');}else{await verifyUnifiedRuntime(rpc);log('DEV','MCP local y recurso de ejecución inline r9 verificados.');}}
  if(!stopping)launch('API',process.execPath,[join(root,'apps/api/dist/main.js')],root);
 }catch{log('DEV','MCP_RUNTIME_MISMATCH: catálogo o recurso local incompatible. Se detiene el arranque sin autorizar ejecución.');stop(1)}
}
let existing=false;
if(!skipNgrok){
 const list=await tunnels();
 existing=list.some(matches);
 if(list.length&&!existing)throw Error('Ngrok ya tiene otro túnel; deténlo o usa --no-ngrok');
}
process.on('SIGINT',()=>stop());
process.on('SIGTERM',()=>stop());
log('DEV','Iniciando servicios locales...');
if(unifiedExecution)log('DEV','v8.1: ejecución unificada autorizada por Play; rama aislada y CI obligatorio.');
else if(unifiedPreview)log('DEV','v8.1: vista previa de vinculación y planificación; sin ejecución automática.');
if(integrationPr)log('DEV','Integración: Play autoriza PR borrador al completar todas las actividades AGENT verificadas; sin merge automático.');
if(localCd)log('DEV','CD local obligatorio: conecta ACC Connector antes de Play.');
if(claudeCode)log('DEV','Claude Code local: Play inicia planificación y desarrollo sin prompt Desktop; CI de actividades local, push verificado a rama aislada.');
launch('MCP',process.execPath,[join(root,'apps/mcp/dist/main.mjs')],root);
launch('WEB',process.execPath,[vite,'--clearScreen','false'],web);
if(!skipNgrok&&!existing){
 launch('NGROK','ngrok',['http','--url='+domain,'8787','--log=stdout','--log-format=logfmt','--log-level=warn'],root);
}else if(existing){state.NGROK=true;log('NGROK','Reutilizando túnel existente hacia 8787')}
else log('NGROK','Omitido por --no-ngrok');
const deadline=Date.now()+30000;
async function check(){
 if(stopping)return;
 if(!skipNgrok&&!state.NGROK&&(await tunnels()).some(matches)){
 state.NGROK=true;log('NGROK','Túnel detectado: '+wanted+' -> 8787');maybeReady();
 }
 if(stopping)return;
 if(Date.now()>=deadline){printSummary();return}
 if(!summaryShown)timer=setTimeout(check,500);
}
await check();
