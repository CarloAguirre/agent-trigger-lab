// Native API entrypoint; the runtime reads its validated configuration.
try {
 const {startNestControl}=await import('./bootstrap.js');
 await startNestControl();
} catch {
 console.error('ACC API startup refused. Verify local PostgreSQL, migrations, activation and MCP emitter. No JSON fallback.');
 process.exitCode=1;
 if(process.connected)process.disconnect?.();
}
