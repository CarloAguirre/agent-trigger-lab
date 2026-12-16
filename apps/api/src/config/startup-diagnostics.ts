// Never print raw exception messages, URLs, connection strings or stack traces.
const messages:Record<string,string>={
 'ACC_DATABASE_URL is required; JSON fallback disabled':'ACC_DATABASE_URL missing; check apps/api/.env or root .env.',
 'Invalid PostgreSQL connection URL':'Invalid PostgreSQL connection URL.',
 'Use the local acc PostgreSQL database':'Configured database is not the local acc database.',
 'Cannot read ACC environment configuration':'Cannot read environment configuration.',
 'ACC_STATE_ROOT must not be empty':'ACC_STATE_ROOT is empty.',
 'Invalid PostgreSQL activation marker; inspect offline':'Invalid local activation marker; inspect offline.',
 'PostgreSQL activation required. Run npm run db:activate offline.':'Local activation marker missing; verify the original state root before activating.',
 'PostgreSQL activation missing or does not match this database':'Activation mismatch; verify original database and state root. Do not overwrite activation.',
 'Pending database migrations':'Pending database migrations; stop ACC and run npm run db:migrate.',
 'Another ACC runtime or offline operation owns PostgreSQL':'Another ACC runtime or offline operation owns PostgreSQL. Close the other instance.',
 'ACC PostgreSQL ownership lost':'PostgreSQL runtime ownership lost.',
 'MCP no disponible':'MCP emitter unavailable during recovery.',
 'Canal MCP no disponible o solicitud rechazada. Comprueba los servicios; no reintentes a ciegas.':'MCP planning emitter unavailable during recovery.',
};
const codes:Record<string,string>={
 ECONNREFUSED:'Connection refused. Verify PostgreSQL is running and the configured port is reachable.',
 ETIMEDOUT:'Connection timed out. Verify PostgreSQL and the local emitter.',
 EADDRINUSE:'API port already in use. Close the other ACC process.',
 '28P01':'PostgreSQL authentication failed. Verify existing configuration without exposing credentials.',
 '3D000':'Configured PostgreSQL database does not exist.',
 '42P01':'Expected database table missing. Verify migration status.',
};
export function startupHint(error:unknown):string{
 const visited=new Set<unknown>(),queue=[error];
 while(queue.length&&visited.size<16){
  const current=queue.shift();
  if(!current||typeof current!=='object'||visited.has(current))continue;
  visited.add(current);const e=current as Record<string,unknown>;
  if(typeof e.message==='string'&&Object.hasOwn(messages,e.message))return messages[e.message];
  if(typeof e.code==='string'&&Object.hasOwn(codes,e.code))return codes[e.code];
  queue.push(e.cause,e.driverError);
  if(Array.isArray(e.errors))queue.push(...e.errors.slice(0,8));
 }
 return 'Unclassified startup failure; check database connectivity, migration status and existing runtime ownership. Sensitive exception details withheld.';
}
