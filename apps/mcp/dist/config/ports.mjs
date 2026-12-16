export function readMcpPorts(env = process.env) { return { mcp: Number(env.PORT || 8787), admin: Number(env.ADMIN_PORT || 8788) }; }
export const LOOPBACK = '127.0.0.1';
