// Load the current root API configuration only in the API process.
import {fileURLToPath} from 'node:url';
try{process.loadEnvFile(fileURLToPath(new URL('../../../.env',import.meta.url)));}catch(error){if(error.code!=='ENOENT')throw error;}
try{await import('../dist/nest/main.js');}catch{
 console.error('ACC API startup refused. Verify local PostgreSQL, migrations, activation and MCP emitter. No JSON fallback.');
 process.exitCode=1;if(process.connected)process.disconnect();
}
