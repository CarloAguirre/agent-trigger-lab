import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {PORTS,API_ORIGIN} from '@agent/contracts';
const proxy=Object.fromEntries(['/api','/legacy','/app.js','/projects.js','/style.css'].map(path=>[path,{target:API_ORIGIN,changeOrigin:true}]));
export default defineConfig({plugins:[react()],server:{host:'127.0.0.1',port:PORTS.web,strictPort:true,cors:false,proxy},preview:{host:'127.0.0.1',port:PORTS.web,strictPort:true,proxy}});
