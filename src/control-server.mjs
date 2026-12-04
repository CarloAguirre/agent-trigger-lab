// Compatibility entrypoint for prior lab commands and tests.
import {pathToFileURL} from 'node:url';
import {startControl} from '../apps/api/src/control-server.mjs';
export * from '../apps/api/src/control-server.mjs';
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)startControl();
