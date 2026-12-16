// Native API entrypoint; the runtime reads its validated configuration.
import {startupHint} from './config/startup-diagnostics.js';
try {
 const {startNestControl}=await import('./bootstrap.js');
 await startNestControl();
} catch (error) {
 console.error('ACC API startup refused. Verify local PostgreSQL, migrations, activation and MCP emitter. No JSON fallback.');
 console.error('ACC startup diagnostic: '+startupHint(error));
 process.exitCode=1;
 if(process.connected)process.disconnect?.();
}
