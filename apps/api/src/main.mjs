// Historical entrypoint; configuration and startup live in compiled main.js.
try {await import('../dist/main.js');} catch {
 console.error('ACC API startup refused. Build the API first. No JSON fallback.');
 process.exitCode=1;
 if(process.connected)process.disconnect?.();
}
