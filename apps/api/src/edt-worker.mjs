import {readFileSync} from 'node:fs';
import {parseEDT,sha256} from './project-workspace.mjs';
import {readEDTSheets} from './edt-ooxml.mjs';

try{
 const buffer=readFileSync(process.argv[2]);
 const sheets=await readEDTSheets(buffer);
 const digest=sha256(buffer),parsed=parseEDT(sheets,digest);
 process.stdout.write(JSON.stringify({digest,parsed}));
}catch(e){console.error(String(e.message).slice(0,400));process.exitCode=1;}
