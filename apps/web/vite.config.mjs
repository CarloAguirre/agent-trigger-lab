import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {PORTS,API_ORIGIN} from '@agent/contracts';
const proxy=Object.fromEntries(['/api','/legacy','/app.js','/projects.js','/style.css'].map(path=>[path,{target:API_ORIGIN,changeOrigin:true}]));
export default defineConfig({plugins:[react()],define:{__ACC_UNIFIED_PREVIEW__:JSON.stringify(process.env.ACC_UNIFIED_PREVIEW==='1'),__ACC_UNIFIED_EXECUTION__:JSON.stringify(process.env.ACC_UNIFIED_EXECUTION==='1'),__ACC_LOCAL_CD__:JSON.stringify(process.env.ACC_LOCAL_CD==='1'),__ACC_CLAUDE_CODE__:JSON.stringify(process.env.ACC_CLAUDE_CODE==='1'),__ACC_GLOBAL_MODE__:JSON.stringify(process.env.ACC_GLOBAL_MODE==='1')},server:{host:'127.0.0.1',port:PORTS.web,strictPort:true,cors:false,proxy},preview:{host:'127.0.0.1',port:PORTS.web,strictPort:true,proxy}});
