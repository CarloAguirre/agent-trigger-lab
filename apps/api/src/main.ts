// Native compiled API entrypoint. Load configuration before creating the runtime.
import {fileURLToPath} from 'node:url';

try {
 try {
  process.loadEnvFile(fileURLToPath(new URL('../../../.env',import.meta.url)));
 } catch (error:unknown) {
  if (!(error instanceof Error) || (error as NodeJS.ErrnoException).code!=='ENOENT') throw error;
 }
 const {startNestControl}=await import('./bootstrap.js');
 await startNestControl();
} catch {
 console.error('ACC API startup refused. Verify local PostgreSQL, migrations, activation and MCP emitter. No JSON fallback.');
 process.exitCode=1;
 if(process.connected)process.disconnect?.();
}
