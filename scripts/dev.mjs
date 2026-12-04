import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join,dirname} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),web=join(root,'apps/web');
const require=createRequire(join(web,'package.json'));const vite=join(dirname(require.resolve('vite/package.json')),'bin/vite.js');
const children=[];let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;process.exitCode=code;for(const c of children)c.kill()}
for(const [file,cwd] of [[join(root,'apps/api/src/main.mjs'),root],[join(root,'apps/mcp/src/server.mjs'),root],[vite,web]]){const child=spawn(process.execPath,[file],{cwd,stdio:'inherit',windowsHide:true});children.push(child);child.on('error',e=>{console.error(e.message);stop(1)});child.on('exit',code=>{if(!stopping)stop(code||1)})}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
