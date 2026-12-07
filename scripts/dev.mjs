import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join,dirname} from 'node:path';
import {createInterface} from 'node:readline';
import {stripVTControlCharacters} from 'node:util';

const root=fileURLToPath(new URL('../',import.meta.url)),web=join(root,'apps/web');
const require=createRequire(join(web,'package.json'));
const vite=join(dirname(require.resolve('vite/package.json')),'bin/vite.js');
const children=[];
const state={WEB:false,API:false,MCP:false,EMITTER:false,NGROK:false};
let apiChild=null,apiStarted=false,stopping=false,sessionCode='',summaryShown=false,timer=null;
const skipNgrok=process.argv.includes('--no-ngrok');
const unifiedExecution=process.argv.includes('--unified-execute');
const multiAgent=process.argv.includes('--multi-agent');
const localCd=process.argv.includes('--local-cd')||multiAgent;
if(multiAgent&&(unifiedExecution||process.argv.includes('--unified-preview')))throw Error('Selecciona un solo modo de ejecución');
const multiBridgeKey=multiAgent?randomBytes(32).toString('hex'):undefined,multiClaimKey=multiAgent?randomBytes(32).toString('hex'):undefined;
if(localCd&&!unifiedExecution&&!multiAgent)throw Error('--local-cd requiere --unified-execute');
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
 if(apiChild?.connected&&apiChild.exitCode===null&&apiChild.signalCode===null){apiChild.once('exit',finish);apiChild.send('acc-shutdown',err=>{if(err){apiChild.kill();finish();}});}
 else finish();
}
function launch(name,command,args,cwd){
 const env={...process.env,NO_COLOR:'1',FORCE_COLOR:'0'};
 delete env.ACC_MULTI_AGENT;delete env.ACC_MULTI_BRIDGE_KEY;delete env.ACC_MULTI_CLAIM_KEY;
 if(multiAgent&&['API','MCP','WEB'].includes(name))env.ACC_MULTI_AGENT='1';
 if(multiAgent&&multiBridgeKey&&multiClaimKey&&(name==='API'||name==='MCP')){env.ACC_MULTI_BRIDGE_KEY=multiBridgeKey;env.ACC_MULTI_CLAIM_KEY=multiClaimKey}
 delete env.ACC_UNIFIED_BRIDGE_KEY;delete env.ACC_UNIFIED_PREVIEW;delete env.ACC_UNIFIED_EXECUTION;delete env.ACC_LOCAL_CD;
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
 if(!stopping&&!apiStarted&&state.MCP&&state.EMITTER){apiStarted=true;launch('API',process.execPath,[join(root,'apps/api/dist/main.js')],root);}
 log(name,(isError?'stderr: ':'')+line);
 maybeReady();
 });
 }
 child.on('error',e=>{log(name,'No se pudo iniciar: '+e.message);if(sessionCode&&!summaryShown)printSummary();stop(1)});
 child.on('exit',(code,signal)=>{if(!stopping){log(name,'Proceso detenido ('+(code??signal)+')');stop(code||1)}});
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
if(multiAgent)log('DEV','v9 experimental: plan revisado, sesiones aisladas, CI/CD obligatorio.');
else if(unifiedExecution)log('DEV','v8.1: ejecución unificada autorizada por Play; rama aislada y CI obligatorio.');
else if(unifiedPreview)log('DEV','v8.1: vista previa de vinculación y planificación; sin ejecución automática.');
if(localCd)log('DEV','CD local obligatorio: conecta ACC Connector antes de Play.');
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
