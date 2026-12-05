import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
// Resolve the already declared Web build dependency; no extra package or network access.
const require=createRequire(new URL('../../web/package.json',import.meta.url));
const {buildSync}=require('esbuild');
export function workspaceReactBundle(){
 return buildSync({entryPoints:[fileURLToPath(new URL('../../web/src/workspace-roadmap.jsx',import.meta.url))],bundle:true,write:false,minify:true,charset:'utf8',format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},legalComments:'inline'}).outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
}
