import {pathToFileURL} from 'node:url';
import {startMcp} from '../apps/mcp/src/server.mjs';
export * from '../apps/mcp/src/server.mjs';
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)startMcp();
