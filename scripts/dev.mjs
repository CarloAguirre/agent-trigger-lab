import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join,dirname} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),web=join(root,'apps/web');
const require=createRequire(join(web,'package.json'));const vite=join(dirname(require.resolve('vite/package.json')),'bin/vite.js');
const children=[];let stopping=false;
const domain=process.env.AGENT_NGROK_DOMAIN||'corruptively-nonadapting-deedee.ngrok-free.dev';
if(!/^[a-z0-9][a-z0-9.-]*\.(?:ngrok-free\.dev|ngrok-free\.app|ngrok\.app)$/i.test(domain)){throw Error('Dominio ngrok inválido')}
const wanted='https://'+domain;
let existing=false;
if(!process.argv.includes('--no-ngrok')){
 try{const response=await fetch('http://127.0.0.1:4040/api/tunnels',{signal:AbortSignal.timeout(2000)});const j=await response.json();if(response.ok&&Array.isArray(j.tunnels)){existing=j.tunnels.some(t=>t.public_url===wanted&&/^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1):8787\/?$/.test(t.config?.addr||''));if(j.tunnels.length&&!existing)throw Error('Ngrok ya tiene otro túnel; deténlo o usa --no-ngrok')}}catch(e){if(e.message.startsWith('Ngrok ya'))throw e;}
}

function stop(code=0){if(stopping)return;stopping=true;process.exitCode=code;for(const c of children)c.kill()}
for(const [file,cwd] of [[join(root,'apps/api/src/main.mjs'),root],[join(root,'apps/mcp/src/server.mjs'),root],[vite,web]]){const child=spawn(process.execPath,[file],{cwd,stdio:'inherit',windowsHide:true});children.push(child);child.on('error',e=>{console.error(e.message);stop(1)});child.on('exit',code=>{if(!stopping)stop(code||1)})}
if(!process.argv.includes('--no-ngrok')&&!existing){const child=spawn('ngrok',['http','--url='+domain,'8787'],{cwd:root,stdio:'inherit',windowsHide:true});children.push(child);child.on('error',e=>{console.error('No se pudo iniciar ngrok:',e.message);stop(1)});child.on('exit',code=>{if(!stopping)stop(code||1)})}else if(existing)console.log('Ngrok: reutilizando túnel existente hacia 8787');
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
