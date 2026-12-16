// Native API entrypoint; the runtime reads its validated configuration.
import {startupHint} from './config/startup-diagnostics.js';
import {loadApiConfig} from './config/api-config.js';
import {readActivation} from './database/activation-marker.js';
try {
 // Reject an invalid or unactivated local state before loading NestJS,
 // TypeORM and the full application graph. Bootstrap repeats the guard.
 const {stateRoot}=loadApiConfig();
 if(!readActivation(stateRoot))throw Error('PostgreSQL activation required. Run npm run db:activate offline.');
 const {startNestControl}=await import('./bootstrap.js');
 await startNestControl();
} catch (error) {
 console.error('ACC API startup refused. Verify local PostgreSQL, migrations, activation and MCP emitter. No JSON fallback.');
 console.error('ACC startup diagnostic: '+startupHint(error));
 process.exitCode=1;
 if(process.connected)process.disconnect?.();
}
