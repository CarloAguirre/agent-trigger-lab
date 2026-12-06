// Historical launcher; native implementation is emitted by npm run build:mcp.
import {pathToFileURL} from 'node:url';
import {startMcp} from '../dist/main.mjs';
export * from '../dist/main.mjs';
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)startMcp();
